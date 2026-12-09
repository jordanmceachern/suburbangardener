/* eslint-disable prettier/prettier */
import type { ImageCalibration, ImagePointPx, PointM } from "./types";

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

function assertScale(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be positive and finite.`);
  }
}

export function imagePixelToMetres(
  point: ImagePointPx,
  calibration: ImageCalibration
): PointM {
  assertScale(calibration.metersPerPixel, "Image scale");
  return {
    xM: point.xPx * calibration.metersPerPixel,
    yM: point.yPx * calibration.metersPerPixel,
  };
}

export function metresToImagePixel(
  point: PointM,
  calibration: ImageCalibration
): ImagePointPx {
  assertScale(calibration.metersPerPixel, "Image scale");
  return {
    xPx: point.xM / calibration.metersPerPixel,
    yPx: point.yM / calibration.metersPerPixel,
  };
}

export function worldToStage(point: PointM, viewport: StageViewport): StagePointPx {
  assertScale(viewport.pixelsPerMetre, "Viewport scale");
  assertScale(viewport.zoom, "Viewport zoom");
  const zoomedScale = viewport.pixelsPerMetre * viewport.zoom;
  return {
    xPx: point.xM * zoomedScale + viewport.offsetXPx,
    yPx: point.yM * zoomedScale + viewport.offsetYPx,
  };
}

export function stageToWorld(point: StagePointPx, viewport: StageViewport): PointM {
  assertScale(viewport.pixelsPerMetre, "Viewport scale");
  assertScale(viewport.zoom, "Viewport zoom");
  const zoomedScale = viewport.pixelsPerMetre * viewport.zoom;
  return {
    xM: (point.xPx - viewport.offsetXPx) / zoomedScale,
    yM: (point.yPx - viewport.offsetYPx) / zoomedScale,
  };
}

export function fitViewport(
  widthPx: number,
  heightPx: number,
  boundsM: { widthM: number; heightM: number },
  paddingPx = 24
): StageViewport {
  assertScale(boundsM.widthM, "Plan width");
  assertScale(boundsM.heightM, "Plan height");
  const usableWidth = Math.max(1, widthPx - paddingPx * 2);
  const usableHeight = Math.max(1, heightPx - paddingPx * 2);
  const pixelsPerMetre = Math.min(
    usableWidth / boundsM.widthM,
    usableHeight / boundsM.heightM
  );
  return {
    widthPx,
    heightPx,
    pixelsPerMetre,
    offsetXPx: (widthPx - boundsM.widthM * pixelsPerMetre) / 2,
    offsetYPx: (heightPx - boundsM.heightM * pixelsPerMetre) / 2,
    zoom: 1,
  };
}
