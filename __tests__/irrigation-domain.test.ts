import { buildGraphIndex, findCycles, validateGraph } from "@/lib/irrigation/graph";
import { plannerReducer, createPlannerState } from "@/lib/irrigation/plannerReducer";
import {
  createImageCalibration,
  distanceM,
  getPlanBoundsM,
  snapPointM,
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
      { id: "source", kind: "source", label: "Water source", positionM: { xM: 1, yM: 2 } },
      { id: "joint", kind: "joint", label: "Joint 1", positionM: { xM: 4, yM: 6 } },
      { id: "head", kind: "head", label: "Sprinkler 1", positionM: { xM: 8, yM: 6 }, demandLpm: 8 },
    ],
    edges: [
      { id: "edge-1", from: "source", to: "joint", diameterMm: 25, material: "PVC" },
      { id: "edge-2", from: "joint", to: "head", diameterMm: 20, material: "PVC" },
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
    expect(imagePixelToMetres({ xPx: 200, yPx: 80 }, calibration)).toEqual({ xM: 10, yM: 4 });
  });

  it("rejects coincident calibration points", () => {
    expect(() =>
      createImageCalibration({ xPx: 10, yPx: 10 }, { xPx: 10, yPx: 10 }, 5)
    ).toThrow("distinct");
  });

  it("snaps and clamps positions in meter space", () => {
    expect(snapPointM({ xM: 4.76, yM: -1 }, 0.5, { widthM: 18, heightM: 12 })).toEqual({
      xM: 5,
      yM: 0,
    });
    expect(distanceM({ xM: 0, yM: 0 }, { xM: 3, yM: 4 })).toBe(5);
  });

  it("round-trips world and stage coordinates through pan and zoom", () => {
    const viewport = {
      ...fitViewport(800, 500, { widthM: 18, heightM: 12 }),
      zoom: 1.5,
      offsetXPx: 37,
      offsetYPx: -14,
    };
    const point = { xM: 7.25, yM: 4.5 };
    const result = stageToWorld(worldToStage(point, viewport), viewport);
    expect(result.xM).toBeCloseTo(point.xM);
    expect(result.yM).toBeCloseTo(point.yM);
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
    expect(getPlanBoundsM(plan)).toEqual({ widthM: 40, heightM: 25 });
  });
});

describe("irrigation graph", () => {
  it("indexes incident pipes", () => {
    const graph = buildGraphIndex(fixture());
    expect(graph.adjacentEdges.get("joint")?.map((edge) => edge.id)).toEqual([
      "edge-1",
      "edge-2",
    ]);
  });

  it("reports cycles and disconnected nodes", () => {
    const plan = fixture();
    plan.edges.push({ id: "edge-3", from: "head", to: "source", diameterMm: 20, material: "PVC" });
    plan.nodes.push({ id: "loose", kind: "joint", label: "Loose joint", positionM: { xM: 0, yM: 0 } });
    expect(findCycles(plan)[0]).toEqual(expect.arrayContaining(["source", "joint", "head"]));
    expect(validateGraph(plan).map((diagnostic) => diagnostic.code)).toEqual(
      expect.arrayContaining(["cycle", "disconnected-node"])
    );
  });

  it("rejects duplicate and self pipes", () => {
    const plan = fixture();
    plan.edges.push({ id: "edge-3", from: "joint", to: "source", diameterMm: 20, material: "PVC" });
    plan.edges.push({ id: "edge-4", from: "head", to: "head", diameterMm: 20, material: "PVC" });
    expect(validateGraph(plan).map((diagnostic) => diagnostic.code)).toEqual(
      expect.arrayContaining(["duplicate-edge", "self-edge"])
    );
  });
});

describe("planner reducer", () => {
  it("deletes connected pipes atomically and supports undo", () => {
    const initial = fixture();
    const state = createPlannerState(initial);
    const deleted = plannerReducer(state, { type: "delete-node", nodeId: "joint" });
    expect(deleted.present.nodes.map((node) => node.id)).not.toContain("joint");
    expect(deleted.present.edges).toHaveLength(0);
    const restored = plannerReducer(deleted, { type: "undo" });
    expect(restored.present).toEqual(initial);
  });

  it("prevents duplicate pipes and supports redo", () => {
    const state = createPlannerState(fixture());
    const duplicate = plannerReducer(state, {
      type: "add-edge",
      edge: { id: "new", from: "joint", to: "source", diameterMm: 20, material: "PVC" },
    });
    expect(duplicate.present.edges).toHaveLength(2);
    const moved = plannerReducer(state, {
      type: "move-node",
      nodeId: "head",
      positionM: { xM: 9, yM: 7 },
    });
    const undone = plannerReducer(moved, { type: "undo" });
    const redone = plannerReducer(undone, { type: "redo" });
    expect(redone.present.nodes.find((node) => node.id === "head")?.positionM).toEqual({ xM: 9, yM: 7 });
  });
});
