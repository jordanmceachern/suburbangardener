/* eslint-disable prettier/prettier */
import type {
  IrrigationPlan,
  PlannerSelection,
  Position,
  PipeEdge,
  PipeNode,
} from "./types";
import { createEmptyPlan } from "./types";

export type PlannerMode =
  | "idle"
  | "calibrating"
  | "placing-source"
  | "placing-joint"
  | "placing-head"
  | "connecting";

export interface PlannerHistoryState {
  present: IrrigationPlan;
  past: IrrigationPlan[];
  future: IrrigationPlan[];
  selection: PlannerSelection;
  mode: PlannerMode;
  connectingFrom: string | null;
}

export type PlannerAction =
  | { type: "select"; selection: PlannerSelection }
  | { type: "set-mode"; mode: PlannerMode }
  | { type: "begin-connection"; nodeId: string }
  | { type: "cancel" }
  | { type: "add-node"; node: PipeNode }
  | { type: "move-node"; nodeId: string; position: Position }
  | { type: "update-node"; node: PipeNode }
  | { type: "delete-node"; nodeId: string }
  | { type: "add-edge"; edge: PipeEdge }
  | { type: "update-edge"; edge: PipeEdge }
  | { type: "delete-edge"; edgeId: string }
  | { type: "set-yard-image"; image: IrrigationPlan["yardImage"] }
  | { type: "set-garden-size"; width: number; length: number }
  | { type: "replace-plan"; plan: IrrigationPlan }
  | { type: "load-plan"; plan: IrrigationPlan }
  | { type: "undo" }
  | { type: "redo" };

export const createPlannerState = (
  plan: IrrigationPlan = createEmptyPlan()
): PlannerHistoryState => ({
  present: plan,
  past: [],
  future: [],
  selection: null,
  mode: "idle",
  connectingFrom: null,
});

/**
 * Commits the next plan to the state, updating the past and future plans
 * and trimming the past plans to the most recent 20.
 */
function commit(
  state: PlannerHistoryState,
  nextPlan: IrrigationPlan,
  updates: Partial<PlannerHistoryState> = {}
): PlannerHistoryState {
  if (nextPlan === state.present) return { ...state, ...updates };
  return {
    ...state,
    ...updates,
    present: nextPlan,
    past: [...state.past, state.present].slice(-20),
    future: [],
  };
}

/**
 * Reducer function to handle state changes in the planner.
 * It updates the state based on the given action type and payload.
 */
export function plannerReducer(
  state: PlannerHistoryState,
  action: PlannerAction
): PlannerHistoryState {
  switch (action.type) {
    case "select":
      return { ...state, selection: action.selection, mode: "idle" };
    case "set-mode":
      return {
        ...state,
        mode: action.mode,
        connectingFrom:
          action.mode === "connecting" ? state.connectingFrom : null,
      };
    case "begin-connection":
      if (!state.present.nodes.some(node => node.id === action.nodeId)) {
        return state;
      }
      return {
        ...state,
        mode: "connecting",
        connectingFrom: action.nodeId,
        selection: { kind: "node", id: action.nodeId },
      };
    case "cancel":
      return {
        ...state,
        mode: "idle",
        connectingFrom: null,
        selection: null,
      };
    case "add-node":
      if (state.present.nodes.some(node => node.id === action.node.id)) {
        return state;
      }
      return commit(
        state,
        { ...state.present, nodes: [...state.present.nodes, action.node] },
        {
          mode: "idle",
          connectingFrom: null,
          selection: { kind: "node", id: action.node.id },
        }
      );
    case "move-node":
      return commit(state, {
        ...state.present,
        nodes: state.present.nodes.map(node =>
          node.id === action.nodeId
            ? { ...node, position: action.position }
            : node
        ),
      });
    case "update-node": {
      if (!state.present.nodes.some(node => node.id === action.node.id)) {
        return state;
      }
      return commit(state, {
        ...state.present,
        nodes: state.present.nodes.map(node =>
          node.id === action.node.id ? action.node : node
        ),
      });
    }
    case "delete-node":
      if (!state.present.nodes.some(node => node.id === action.nodeId)) {
        return state;
      }
      return commit(
        state,
        {
          ...state.present,
          nodes: state.present.nodes.filter(node => node.id !== action.nodeId),
          edges: state.present.edges.filter(
            edge => edge.from !== action.nodeId && edge.to !== action.nodeId
          ),
        },
        { selection: null, mode: "idle", connectingFrom: null }
      );
    case "add-edge": {
      const nodeIds = new Set(state.present.nodes.map(node => node.id));
      const duplicate = state.present.edges.some(
        edge =>
          (edge.from === action.edge.from && edge.to === action.edge.to) ||
          (edge.from === action.edge.to && edge.to === action.edge.from)
      );
      if (
        action.edge.from === action.edge.to ||
        !nodeIds.has(action.edge.from) ||
        !nodeIds.has(action.edge.to) ||
        duplicate ||
        state.present.edges.some(edge => edge.id === action.edge.id)
      ) {
        return state;
      }
      return commit(
        state,
        { ...state.present, edges: [...state.present.edges, action.edge] },
        {
          mode: "idle",
          connectingFrom: null,
          selection: { kind: "edge", id: action.edge.id },
        }
      );
    }
    case "update-edge":
      if (!state.present.edges.some(edge => edge.id === action.edge.id)) {
        return state;
      }
      return commit(state, {
        ...state.present,
        edges: state.present.edges.map(edge =>
          edge.id === action.edge.id ? action.edge : edge
        ),
      });
    case "delete-edge":
      return commit(
        state,
        {
          ...state.present,
          edges: state.present.edges.filter(edge => edge.id !== action.edgeId),
        },
        {
          selection:
            state.selection?.kind === "edge" &&
            state.selection.id === action.edgeId
              ? null
              : state.selection,
        }
      );
    case "set-yard-image":
      return commit(
        state,
        { ...state.present, yardImage: action.image },
        { selection: null, mode: action.image ? "calibrating" : "idle" }
      );
    case "set-garden-size": {
      const yardImage = state.present.yardImage;
      if (!yardImage) return state;
      return {
        ...state,
        present: {
          ...state.present,
          yardImage: {
            ...yardImage,
            gardenSizeFeet: { width: action.width, length: action.length },
          },
        },
      };
    }
    case "load-plan":
      return createPlannerState(action.plan);
    case "replace-plan":
      return commit(state, action.plan, {
        selection: null,
        mode: "idle",
        connectingFrom: null,
      });
    case "undo": {
      const previous = state.past.at(-1);
      if (!previous) return state;
      return {
        ...state,
        present: previous,
        past: state.past.slice(0, -1),
        future: [state.present, ...state.future],
        selection: null,
        mode: "idle",
        connectingFrom: null,
      };
    }
    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return {
        ...state,
        present: next,
        past: [...state.past, state.present],
        future: state.future.slice(1),
        selection: null,
        mode: "idle",
        connectingFrom: null,
      };
    }
    default:
      return state;
  }
}
