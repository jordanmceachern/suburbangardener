export type NodeKind = "source" | "joint" | "head";

export interface PointM {
  xM: number;
  yM: number;
}

export interface ImagePointPx {
  xPx: number;
  yPx: number;
}

interface BasePipeNode {
  id: string;
  label: string;
  positionM: PointM;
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
  diameterMm: number;
  material: string;
}

export interface ImageCalibration {
  firstPointPx: ImagePointPx;
  secondPointPx: ImagePointPx;
  knownDistanceM: number;
  metersPerPixel: number;
}

export interface YardImageMetadata {
  fileName: string;
  naturalWidthPx: number;
  naturalHeightPx: number;
  calibration: ImageCalibration | null;
}

export interface IrrigationPlan {
  schemaVersion: 1;
  name: string;
  gridM: number;
  fallbackBoundsM: {
    widthM: number;
    heightM: number;
  };
  yardImage: YardImageMetadata | null;
  nodes: PipeNode[];
  edges: PipeEdge[];
}

export type PlannerSelection =
  | { kind: "node"; id: string }
  | { kind: "edge"; id: string }
  | null;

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

export const createEmptyPlan = (): IrrigationPlan => ({
  schemaVersion: 1,
  name: "My irrigation plan",
  gridM: 0.5,
  fallbackBoundsM: { widthM: 18, heightM: 12 },
  yardImage: null,
  nodes: [],
  edges: [],
});
