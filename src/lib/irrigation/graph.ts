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

export function buildGraphIndex(plan: IrrigationPlan): GraphIndex {
  const nodesById = new Map(plan.nodes.map((node) => [node.id, node]));
  const edgesById = new Map(plan.edges.map((edge) => [edge.id, edge]));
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

export function findCycles(plan: IrrigationPlan): string[][] {
  const { nodesById, adjacentEdges } = buildGraphIndex(plan);
  const active = new Set<string>();
  const visited = new Set<string>();
  const path: string[] = [];
  const cycles: string[][] = [];
  const canonicalCycles = new Set<string>();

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

export function validateGraph(plan: IrrigationPlan): GraphDiagnostic[] {
  const diagnostics: GraphDiagnostic[] = [];
  const nodeIds = new Set(plan.nodes.map((node) => node.id));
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

  const sources = plan.nodes.filter((node) => node.kind === "source");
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
