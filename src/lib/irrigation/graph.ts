/* eslint-disable prettier/prettier */
import type {
  GraphDiagnostic,
  IrrigationPlan,
  PipeEdge,
  PipeNode,
} from "./types";

export interface GraphIndex {
  nodesById: Map<string, PipeNode>;
  edgesById: Map<string, PipeEdge>;
  adjacentEdges: Map<string, PipeEdge[]>;
}

/**
 * Builds an index of the graph represented by the irrigation plan,
 * mapping node and edge IDs to their respective objects, and
 * creating a mapping of adjacent edges for each node.
 */
export function buildGraphIndex(plan: IrrigationPlan): GraphIndex {
  const nodesById = new Map(plan.nodes.map(node => [node.id, node]));
  const edgesById = new Map(plan.edges.map(edge => [edge.id, edge]));
  const adjacentEdges = new Map<string, PipeEdge[]>();

  for (const edge of plan.edges) {
    for (const nodeId of [edge.from, edge.to]) {
      const connected = adjacentEdges.get(nodeId) ?? [];
      connected.push(edge);
      adjacentEdges.set(nodeId, connected);
    }
  }

  return { nodesById, edgesById, adjacentEdges };
}

/**
 * Finds all node IDs connected to the given source node ID in the irrigation plan,
 * using the graph index to traverse adjacent edges.
 */
export function findConnectedNodeIds(
  plan: IrrigationPlan,
  sourceId: string
): Set<string> {
  const { nodesById, adjacentEdges } = buildGraphIndex(plan);
  if (!nodesById.has(sourceId)) return new Set();

  const visited = new Set<string>([sourceId]);
  const pending = [sourceId];
  while (pending.length > 0) {
    const current = pending.pop()!;
    for (const edge of adjacentEdges.get(current) ?? []) {
      const next = edge.from === current ? edge.to : edge.from;
      if (!nodesById.has(next) || visited.has(next)) continue;
      visited.add(next);
      pending.push(next);
    }
  }
  return visited;
}

/**
 * Detects cycles in the irrigation plan by traversing the graph and
 * identifying loops in the path. Returns an array of cycles, each
 * represented as an array of node IDs.
 */
export function findCycles(plan: IrrigationPlan): string[][] {
  const { nodesById, adjacentEdges } = buildGraphIndex(plan);
  const active = new Set<string>();
  const visited = new Set<string>();
  const path: string[] = [];
  const cycles: string[][] = [];
  const canonicalCycles = new Set<string>();

  /** Records a discovered cycle once in a direction-independent form. */
  const addCycle = (fromIndex: number) => {
    const cycle = path.slice(fromIndex);
    const rotations = cycle.map((_, index) =>
      [...cycle.slice(index), ...cycle.slice(0, index)].join("→")
    );
    const reverse = [...cycle].reverse();
    const reversedRotations = reverse.map((_, index) =>
      [...reverse.slice(index), ...reverse.slice(0, index)].join("→")
    );
    const key = [...rotations, ...reversedRotations].sort()[0];
    if (!canonicalCycles.has(key)) {
      canonicalCycles.add(key);
      cycles.push([...cycle, cycle[0]]);
    }
  };

  /** Traverses connected nodes with depth-first cycle detection. */
  const visit = (nodeId: string, parentId: string | null) => {
    visited.add(nodeId);
    active.add(nodeId);
    path.push(nodeId);

    for (const edge of adjacentEdges.get(nodeId) ?? []) {
      const next = edge.from === nodeId ? edge.to : edge.from;
      if (!nodesById.has(next) || next === parentId) continue;
      if (active.has(next)) {
        const start = path.indexOf(next);
        if (start >= 0) addCycle(start);
      } else if (!visited.has(next)) {
        visit(next, nodeId);
      }
    }

    path.pop();
    active.delete(nodeId);
  };

  for (const node of plan.nodes) {
    if (!visited.has(node.id)) visit(node.id, null);
  }
  return cycles;
}

/**
 * Validates the irrigation plan by checking for errors such as dangling edges,
 * self-edges, duplicate edges, and connectivity issues. Returns an array of
 * diagnostics, each describing an issue found in the plan.
 */
export function validateGraph(plan: IrrigationPlan): GraphDiagnostic[] {
  const diagnostics: GraphDiagnostic[] = [];
  const nodeIds = new Set(plan.nodes.map(node => node.id));
  const endpoints = new Set<string>();

  for (const edge of plan.edges) {
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
      diagnostics.push({
        code: "dangling-edge",
        message: `Pipe ${edge.id} references equipment that does not exist.`,
        edgeId: edge.id,
      });
      continue;
    }
    if (edge.from === edge.to) {
      diagnostics.push({
        code: "self-edge",
        message: "A pipe must connect two different pieces of equipment.",
        edgeId: edge.id,
      });
      continue;
    }
    const key = [edge.from, edge.to].sort().join("::");
    if (endpoints.has(key)) {
      diagnostics.push({
        code: "duplicate-edge",
        message: "These two pieces of equipment already share a pipe.",
        edgeId: edge.id,
      });
    }
    endpoints.add(key);
  }

  const sources = plan.nodes.filter(node => node.kind === "source");
  if (sources.length === 0 && plan.nodes.length > 0) {
    diagnostics.push({
      code: "missing-source",
      message: "Add a water source to complete the layout.",
    });
  } else if (sources.length > 1) {
    diagnostics.push({
      code: "multiple-sources",
      message: "This planner currently supports one active water source.",
    });
  }

  const cycles = findCycles(plan);
  for (const cycle of cycles) {
    diagnostics.push({
      code: "cycle",
      message: `Loop detected: ${cycle.join(" → ")}.`,
      path: cycle,
    });
  }

  if (sources.length === 1) {
    const connected = findConnectedNodeIds(plan, sources[0].id);
    for (const node of plan.nodes) {
      if (!connected.has(node.id)) {
        diagnostics.push({
          code: "disconnected-node",
          message: `${node.label} is not connected to the water source.`,
          nodeId: node.id,
        });
      }
    }
  }

  return diagnostics;
}
