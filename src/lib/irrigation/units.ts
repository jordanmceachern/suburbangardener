/* eslint-disable prettier/prettier */
import type {
  ImageCalibration,
  ImagePointPx,
  IrrigationPlan,
  Position,
} from "./types";

const EPSILON = 1e-9;

/** Validates that a measurement is finite and greater than zero. */
function assertFinitePositive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a positive, finite number.`);
  }
}

/**
 * Converts a measurement in metres to feet.
 * @param metres - The measurement in metres.
 * @returns The measurement in feet.
 */
export function metresToFeet(metres: number): number {
  return metres * 3.280839895;
}

/**
 * Converts a measurement in feet to metres.
 * @param feet - The measurement in feet.
 * @returns The measurement in metres.
 */
export function feetToMetres(feet: number): number {
  return feet / 3.280839895;
}

/**
 * Calculates the distance in pixels between two points.
 * @param a - The first point.
 * @param b - The second point.
 * @returns The distance in pixels between the two points.
 */
export function imageDistancePx(a: ImagePointPx, b: ImagePointPx): number {
  return Math.hypot(a.xPx - b.xPx, a.yPx - b.yPx);
}

/**
 * Creates an image calibration object using two points and a known distance.
 * @param firstPointPx - The first point in pixels.
 * @param secondPointPx - The second point in pixels.
 * @param knownDistance - The known distance between the two points.
 * @returns The image calibration object.
 */
export function createImageCalibration(
  firstPointPx: ImagePointPx,
  secondPointPx: ImagePointPx,
  knownDistance: number
): ImageCalibration {
  assertFinitePositive(knownDistance, "Known distance");
  const pixelDistance = imageDistancePx(firstPointPx, secondPointPx);
  if (!Number.isFinite(pixelDistance) || pixelDistance <= EPSILON) {
    throw new Error("Calibration points must be distinct.");
  }

  return {
    firstPointPx,
    secondPointPx,
    knownDistance,
    metersPerPixel: knownDistance / pixelDistance,
  };
}

/**
 * Calculates the distance in metres between two positions.
 * @param a - The first position.
 * @param b - The second position.
 * @returns The distance in metres between the two positions.
 */
export function distanceMetres(a: Position, b: Position): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Snaps a value to the nearest grid line.
 * @param value - The value to snap.
 * @param grid - The grid spacing.
 * @returns The snapped value.
 */
export function snapToGrid(value: number, grid: number): number {
  assertFinitePositive(grid, "Grid spacing");
  if (!Number.isFinite(value)) {
    throw new Error("Coordinate must be finite.");
  }
  return Math.round(value / grid) * grid;
}

/**
 * Clamps a value between a minimum and maximum value.
 * @param value - The value to clamp.
 * @param minimum - The minimum value.
 * @param maximum - The maximum value.
 * @returns The clamped value.
 */
export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

/**
 * Snaps a point to the nearest grid intersection, within the given bounds.
 * @param point - The point to snap.
 * @param grid - The grid spacing.
 * @param bounds - The bounds within which to snap the point.
 * @returns The snapped point.
 */
export function snapPoint(
  point: Position,
  grid: number,
  bounds: { width: number; height: number }
): Position {
  assertFinitePositive(bounds.width, "Plan width");
  assertFinitePositive(bounds.height, "Plan height");
  return {
    x: clamp(snapToGrid(point.x, grid), 0, bounds.width),
    y: clamp(snapToGrid(point.y, grid), 0, bounds.height),
  };
}

/**
 * Gets the bounds of a plan, either from the calibrated image or fallback bounds.
 * @param plan - The irrigation plan.
 * @returns The bounds of the plan.
 */
export function getPlanBounds(plan: IrrigationPlan): {
  width: number;
  height: number;
} {
  const calibration = plan.yardImage?.calibration;
  if (calibration && plan.yardImage) {
    const width = plan.yardImage.naturalWidthPx * calibration.metersPerPixel;
    const height = plan.yardImage.naturalHeightPx * calibration.metersPerPixel;
    assertFinitePositive(width, "Calibrated image width");
    assertFinitePositive(height, "Calibrated image height");
    return { width, height };
  }
  return plan.fallbackBounds;
}

/**
 * Formats a value in metres to a string with the specified number of fraction digits.
 * @param value - The value in metres.
 * @param fractionDigits - The number of fraction digits to include in the string.
 * @returns The formatted string.
 */
export function formatMetres(value: number, fractionDigits = 2): string {
  return `${value.toFixed(fractionDigits)} m`;
}
