import {
  buildGraphIndex,
  findCycles,
  validateGraph,
} from "@/lib/irrigation/graph";
import {
  plannerReducer,
  createPlannerState,
} from "@/lib/irrigation/plannerReducer";
import {
  createImageCalibration,
  distanceMetres,
  getPlanBounds,
  snapPoint,
} from "@/lib/irrigation/units";
import {
  fitViewport,
  imagePixelToMetres,
  stageToWorld,
  worldToStage,
} from "@/lib/irrigation/transforms";
import type { IrrigationPlan } from "@/lib/irrigation/types";
import { createEmptyPlan } from "@/lib/irrigation/types";

function fixture(): IrrigationPlan {
  return {
    ...createEmptyPlan(),
    nodes: [
      {
        id: "source",
        kind: "source",
        label: "Water source",
        position: { x: 1, y: 2 },
      },
      {
        id: "joint",
        kind: "joint",
        label: "Joint 1",
        position: { x: 4, y: 6 },
      },
      {
        id: "head",
        kind: "head",
        label: "Sprinkler 1",
        position: { x: 8, y: 6 },
        demandLpm: 8,
      },
    ],
    edges: [
      {
        id: "edge-1",
        from: "source",
        to: "joint",
        diameter: 25,
        material: "PVC",
      },
      {
        id: "edge-2",
        from: "joint",
        to: "head",
        diameter: 20,
        material: "PVC",
      },
    ],
  };
}

describe("irrigation units and transforms", () => {
  it("derives meter scale from two image points", () => {
    const calibration = createImageCalibration(
      { xPx: 10, yPx: 20 },
      { xPx: 110, yPx: 20 },
      5
    );
    expect(calibration.metersPerPixel).toBe(0.05);
    expect(imagePixelToMetres({ xPx: 200, yPx: 80 }, calibration)).toEqual({
      x: 10,
      y: 4,
    });
  });

  it("rejects coincident calibration points", () => {
    expect(() =>
      createImageCalibration({ xPx: 10, yPx: 10 }, { xPx: 10, yPx: 10 }, 5)
    ).toThrow("distinct");
  });

  it("snaps and clamps positions in meter space", () => {
    expect(
      snapPoint({ x: 4.76, y: -1 }, 0.5, { width: 18, height: 12 })
    ).toEqual({
      x: 5,
      y: 0,
    });
    expect(distanceMetres({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });

  it("round-trips world and stage coordinates through pan and zoom", () => {
    const viewport = {
      ...fitViewport(800, 500, { width: 18, height: 12 }),
      zoom: 1.5,
      offsetXPx: 37,
      offsetYPx: -14,
    };
    const point = { x: 7.25, y: 4.5 };
    const result = stageToWorld(worldToStage(point, viewport), viewport);
    expect(result.x).toBeCloseTo(point.x);
    expect(result.y).toBeCloseTo(point.y);
  });

  it("uses calibrated image dimensions as plan bounds", () => {
    const plan = fixture();
    const calibration = createImageCalibration(
      { xPx: 0, yPx: 0 },
      { xPx: 100, yPx: 0 },
      10
    );
    plan.yardImage = {
      fileName: "yard.png",
      naturalWidthPx: 400,
      naturalHeightPx: 250,
      calibration,
    };
    expect(getPlanBounds(plan)).toEqual({ width: 40, height: 25 });
  });
});

describe("irrigation graph", () => {
  it("indexes incident pipes", () => {
    const graph = buildGraphIndex(fixture());
    expect(graph.adjacentEdges.get("joint")?.map(edge => edge.id)).toEqual([
      "edge-1",
      "edge-2",
    ]);
  });

  it("reports cycles and disconnected nodes", () => {
    const plan = fixture();
    plan.edges.push({
      id: "edge-3",
      from: "head",
      to: "source",
      diameter: 20,
      material: "PVC",
    });
    plan.nodes.push({
      id: "loose",
      kind: "joint",
      label: "Loose joint",
      position: { x: 0, y: 0 },
    });
    expect(findCycles(plan)[0]).toEqual(
      expect.arrayContaining(["source", "joint", "head"])
    );
    expect(validateGraph(plan).map(diagnostic => diagnostic.code)).toEqual(
      expect.arrayContaining(["cycle", "disconnected-node"])
    );
  });

  it("rejects duplicate and self pipes", () => {
    const plan = fixture();
    plan.edges.push({
      id: "edge-3",
      from: "joint",
      to: "source",
      diameter: 20,
      material: "PVC",
    });
    plan.edges.push({
      id: "edge-4",
      from: "head",
      to: "head",
      diameter: 20,
      material: "PVC",
    });
    expect(validateGraph(plan).map(diagnostic => diagnostic.code)).toEqual(
      expect.arrayContaining(["duplicate-edge", "self-edge"])
    );
  });
});

describe("planner reducer", () => {
  it("deletes connected pipes atomically and supports undo", () => {
    const initial = fixture();
    const state = createPlannerState(initial);
    const deleted = plannerReducer(state, {
      type: "delete-node",
      nodeId: "joint",
    });
    expect(deleted.present.nodes.map(node => node.id)).not.toContain("joint");
    expect(deleted.present.edges).toHaveLength(0);
    const restored = plannerReducer(deleted, { type: "undo" });
    expect(restored.present).toEqual(initial);
  });

  it("prevents duplicate pipes and supports redo", () => {
    const state = createPlannerState(fixture());
    const duplicate = plannerReducer(state, {
      type: "add-edge",
      edge: {
        id: "new",
        from: "joint",
        to: "source",
        diameter: 20,
        material: "PVC",
      },
    });
    expect(duplicate.present.edges).toHaveLength(2);
    const moved = plannerReducer(state, {
      type: "move-node",
      nodeId: "head",
      position: { x: 9, y: 7 },
    });
    const undone = plannerReducer(moved, { type: "undo" });
    const redone = plannerReducer(undone, { type: "redo" });
    expect(
      redone.present.nodes.find(node => node.id === "head")?.position
    ).toEqual({ x: 9, y: 7 });
  });
});
