/* eslint-disable prettier/prettier */
import type {
  ImageCalibration,
  ImagePointPx,
  IrrigationPlan,
  PointM,
} from "./types";

const EPSILON = 1e-9;

function assertFinitePositive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a positive, finite number.`);
  }
}

export function metresToFeet(metres: number): number {
  return metres * 3.280839895;
}

export function feetToMetres(feet: number): number {
  return feet / 3.280839895;
}

export function imageDistancePx(a: ImagePointPx, b: ImagePointPx): number {
  return Math.hypot(a.xPx - b.xPx, a.yPx - b.yPx);
}

export function createImageCalibration(
  firstPointPx: ImagePointPx,
  secondPointPx: ImagePointPx,
  knownDistanceM: number
): ImageCalibration {
  assertFinitePositive(knownDistanceM, "Known distance");
  const pixelDistance = imageDistancePx(firstPointPx, secondPointPx);
  if (!Number.isFinite(pixelDistance) || pixelDistance <= EPSILON) {
    throw new Error("Calibration points must be distinct.");
  }

  return {
    firstPointPx,
    secondPointPx,
    knownDistanceM,
    metersPerPixel: knownDistanceM / pixelDistance,
  };
}

export function distanceM(a: PointM, b: PointM): number {
  return Math.hypot(a.xM - b.xM, a.yM - b.yM);
}

export function snapToGrid(value: number, gridM: number): number {
  assertFinitePositive(gridM, "Grid spacing");
  if (!Number.isFinite(value)) {
    throw new Error("Coordinate must be finite.");
  }
  return Math.round(value / gridM) * gridM;
}

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function snapPointM(
  point: PointM,
  gridM: number,
  boundsM: { widthM: number; heightM: number }
): PointM {
  assertFinitePositive(boundsM.widthM, "Plan width");
  assertFinitePositive(boundsM.heightM, "Plan height");
  return {
    xM: clamp(snapToGrid(point.xM, gridM), 0, boundsM.widthM),
    yM: clamp(snapToGrid(point.yM, gridM), 0, boundsM.heightM),
  };
}

export function getPlanBoundsM(plan: IrrigationPlan): {
  widthM: number;
  heightM: number;
} {
  const calibration = plan.yardImage?.calibration;
  if (calibration && plan.yardImage) {
    const widthM =
      plan.yardImage.naturalWidthPx * calibration.metersPerPixel;
    const heightM =
      plan.yardImage.naturalHeightPx * calibration.metersPerPixel;
    assertFinitePositive(widthM, "Calibrated image width");
    assertFinitePositive(heightM, "Calibrated image height");
    return { widthM, heightM };
  }
  return plan.fallbackBoundsM;
}

export function formatMetres(value: number, fractionDigits = 2): string {
  return `${value.toFixed(fractionDigits)} m`;
}
