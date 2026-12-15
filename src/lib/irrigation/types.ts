export type NodeKind = "source" | "joint" | "head";

/** A plan coordinate expressed in metres. */
export interface Position {
  x: number;
  y: number;
}

export interface ImagePointPx {
  xPx: number;
  yPx: number;
}

interface BasePipeNode {
  id: string;
  label: string;
  /** Position on the plan, expressed in metres. */
  position: Position;
}

export interface SourceNode extends BasePipeNode {
  kind: "source";
}

export interface JointNode extends BasePipeNode {
  kind: "joint";
}

export interface SprinklerHeadNode extends BasePipeNode {
  kind: "head";
  demandLpm: number;
}

export type PipeNode = SourceNode | JointNode | SprinklerHeadNode;

export interface PipeEdge {
  id: string;
  from: string;
  to: string;
  diameter: number;
  material: string;
}

export interface ImageCalibration {
  firstPointPx: ImagePointPx;
  secondPointPx: ImagePointPx;
  /** Real-world distance represented by the calibration points, in metres. */
  knownDistance: number;
  metersPerPixel: number;
}

export interface YardImageMetadata {
  fileName: string;
  naturalWidthPx: number;
  naturalHeightPx: number;
  calibration: ImageCalibration | null;
  /** Overall garden size entered by the user, in feet. */
  gardenSizeFeet?: { width: number; length: number };
}

export interface IrrigationPlan {
  schemaVersion: 1;
  name: string;
  /** Grid spacing in metres. */
  grid: number;
  /** Fallback plan dimensions in metres. */
  fallbackBounds: {
    width: number;
    height: number;
  };
  yardImage: YardImageMetadata | null;
  nodes: PipeNode[];
  edges: PipeEdge[];
}

export type PlannerSelection =
  { kind: "node"; id: string } | { kind: "edge"; id: string } | null;

export type GraphDiagnosticCode =
  | "dangling-edge"
  | "self-edge"
  | "duplicate-edge"
  | "cycle"
  | "disconnected-node"
  | "missing-source"
  | "multiple-sources";

export interface GraphDiagnostic {
  code: GraphDiagnosticCode;
  message: string;
  nodeId?: string;
  edgeId?: string;
  path?: string[];
}

/** Create an empty irrigation plan with default values. */
export const createEmptyPlan = (): IrrigationPlan => ({
  schemaVersion: 1,
  name: "My irrigation plan",
  grid: 0.5,
  fallbackBounds: { width: 18, height: 12 },
  yardImage: null,
  nodes: [],
  edges: [],
});
