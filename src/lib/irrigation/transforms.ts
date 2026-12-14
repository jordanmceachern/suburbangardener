/* eslint-disable prettier/prettier */
import type { ImageCalibration, ImagePointPx, Position } from "./types";

export interface StageViewport {
  widthPx: number;
  heightPx: number;
  pixelsPerMetre: number;
  offsetXPx: number;
  offsetYPx: number;
  zoom: number;
}

export interface StagePointPx {
  xPx: number;
  yPx: number;
}

/** Validates that a scale-related value is finite and greater than zero. */
function assertScale(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be positive and finite.`);
  }
}

/**
 * Converts an image pixel coordinate to metres using the given calibration.
 *
 * @param point - The image pixel coordinate.
 * @param calibration - The calibration data for the image.
 * @returns The corresponding coordinate in metres.
 */
export function imagePixelToMetres(
  point: ImagePointPx,
  calibration: ImageCalibration
): Position {
  assertScale(calibration.metersPerPixel, "Image scale");
  return {
    x: point.xPx * calibration.metersPerPixel,
    y: point.yPx * calibration.metersPerPixel,
  };
}

/**
 * Converts a coordinate in metres to image pixel coordinates using the given calibration.
 *
 * @param point - The coordinate in metres.
 * @param calibration - The calibration data for the image.
 * @returns The corresponding image pixel coordinate.
 */
export function metresToImagePixel(
  point: Position,
  calibration: ImageCalibration
): ImagePointPx {
  assertScale(calibration.metersPerPixel, "Image scale");
  return {
    xPx: point.x / calibration.metersPerPixel,
    yPx: point.y / calibration.metersPerPixel,
  };
}

/**
 * Transforms a world coordinate to a stage pixel coordinate using the given viewport.
 *
 * @param point - The world coordinate.
 * @param viewport - The viewport data.
 * @returns The corresponding stage pixel coordinate.
 */
export function worldToStage(
  point: Position,
  viewport: StageViewport
): StagePointPx {
  assertScale(viewport.pixelsPerMetre, "Viewport scale");
  assertScale(viewport.zoom, "Viewport zoom");
  const zoomedScale = viewport.pixelsPerMetre * viewport.zoom;
  return {
    xPx: point.x * zoomedScale + viewport.offsetXPx,
    yPx: point.y * zoomedScale + viewport.offsetYPx,
  };
}

/**
 * Transforms a stage pixel coordinate to a world coordinate using the given viewport.
 *
 * @param point - The stage pixel coordinate.
 * @param viewport - The viewport data.
 * @returns The corresponding world coordinate.
 */
export function stageToWorld(
  point: StagePointPx,
  viewport: StageViewport
): Position {
  assertScale(viewport.pixelsPerMetre, "Viewport scale");
  assertScale(viewport.zoom, "Viewport zoom");
  const zoomedScale = viewport.pixelsPerMetre * viewport.zoom;
  return {
    x: (point.xPx - viewport.offsetXPx) / zoomedScale,
    y: (point.yPx - viewport.offsetYPx) / zoomedScale,
  };
}

/**
 * Fits the viewport to the given bounds, returning the viewport data.
 *
 * @param widthPx - The width of the viewport in pixels.
 * @param heightPx - The height of the viewport in pixels.
 * @param bounds - The bounds to fit the viewport to.
 * @param paddingPx - Optional padding around the bounds.
 * @returns The fitted viewport data.
 */
export function fitViewport(
  widthPx: number,
  heightPx: number,
  bounds: { width: number; height: number },
  paddingPx = 24
): StageViewport {
  assertScale(bounds.width, "Plan width");
  assertScale(bounds.height, "Plan height");
  const usableWidth = Math.max(1, widthPx - paddingPx * 2);
  const usableHeight = Math.max(1, heightPx - paddingPx * 2);
  const pixelsPerMetre = Math.min(
    usableWidth / bounds.width,
    usableHeight / bounds.height
  );
  return {
    widthPx,
    heightPx,
    pixelsPerMetre,
    offsetXPx: (widthPx - bounds.width * pixelsPerMetre) / 2,
    offsetYPx: (heightPx - bounds.height * pixelsPerMetre) / 2,
    zoom: 1,
  };
}
