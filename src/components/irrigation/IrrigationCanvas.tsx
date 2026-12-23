/* eslint-disable prettier/prettier */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Crop,
  Expand,
  Redo2,
  RotateCcw,
  RotateCw,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  Circle,
  Group,
  Image as KonvaImage,
  Layer,
  Line,
  Rect,
  Stage,
  Text,
} from "react-konva";
import type Konva from "konva";
import { buildGraphIndex } from "@/lib/irrigation/graph";
import {
  clamp,
  distanceMetres,
  getPlanBounds,
  snapPoint,
  snapToGrid,
} from "@/lib/irrigation/units";
import { buttonStyles, cn, irrigationCanvasStyles } from "@/lib/tailwind";
import type { PlannerMode } from "@/lib/irrigation/plannerReducer";
import type {
  IrrigationPlan,
  PipeNode,
  PlannerSelection,
  Position,
} from "@/lib/irrigation/types";

const WORLD_PIXELS_PER_METRE = 40;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const FIT_ZOOM = 1;
const ZOOM_STEP = 0.25;
const MIN_CROP_METRES = 2;
const CROP_HANDLE_SCREEN_PX = 9;
const CROP_EPSILON = 1e-6;

/** A crop area on the plan, expressed in metres from the top-left corner. */
interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type CropCorner = "tl" | "tr" | "bl" | "br";

const CROP_CORNERS: CropCorner[] = ["tl", "tr", "bl", "br"];

interface IrrigationCanvasProps {
  /** The irrigation plan currently displayed on the canvas. */
  plan: IrrigationPlan;
  /** Temporary URL for the yard image, or null when no image is selected. */
  imageUrl: string | null;
  /** Current interaction mode for the planner. */
  mode: PlannerMode;
  /** Currently selected node or pipe. */
  selection: PlannerSelection;
  /** Node that will be used as the start of a pending pipe connection. */
  connectingFrom: string | null;
  /** Points selected while calibrating the yard image, in metres. */
  calibrationPoints: Position[];
  /** Whether there is an earlier plan state to restore. */
  canUndo: boolean;
  /** Whether there is a later plan state to restore. */
  canRedo: boolean;
  /** Called when the user undoes the last plan change. */
  onUndo: () => void;
  /** Called when the user redoes the last undone plan change. */
  onRedo: () => void;
  /** Called with the chosen crop area (metres) and image rotation (degrees); resolves true when the crop was applied. */
  onCrop: (_region: CropRect, _rotationDegrees: number) => Promise<boolean>;
  /** Why the last crop failed, shown beside the canvas; empty when there is no error. */
  cropError?: string;
  /** Called when the user chooses an available canvas background point. */
  onBackgroundPoint: (_point: Position) => void;
  /** Called after a node drag with its new plan position in metres. */
  onMoveNode: (_nodeId: string, _position: Position) => void;
  /** Called when the user selects a node. */
  onSelectNode: (_nodeId: string) => void;
  /** Called when the user selects a pipe. */
  onSelectEdge: (_edgeId: string) => void;
  /** Called when the user connects a node to the pending source node. */
  onConnectNode: (_nodeId: string) => void;
}

const nodeStyles: Record<
  PipeNode["kind"],
  { fill: string; radius: number; symbol: string }
> = {
  source: { fill: "#2563eb", radius: 0.28, symbol: "W" },
  joint: { fill: "#6b7280", radius: 0.18, symbol: "+" },
  head: { fill: "#15803d", radius: 0.23, symbol: "S" },
};

/** Renders the interactive canvas for positioning, connecting, and calibrating irrigation equipment. */
export default function IrrigationCanvas({
  plan,
  imageUrl,
  mode,
  selection,
  connectingFrom,
  calibrationPoints,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onCrop,
  cropError,
  onBackgroundPoint,
  onMoveNode,
  onSelectNode,
  onSelectEdge,
  onConnectNode,
}: IrrigationCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 900, height: 560 });
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [imageRotation, setImageRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [crop, setCrop] = useState<CropRect | null>(null);
  const [isApplyingCrop, setIsApplyingCrop] = useState(false);
  const bounds = useMemo(() => getPlanBounds(plan), [plan]);
  const graph = useMemo(() => buildGraphIndex(plan), [plan]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    /** Syncs the stage width with its host while retaining the fixed workspace height. */
    const update = () => setSize({ width: host.clientWidth, height: 560 });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!imageUrl) {
      setImage(null);
      return;
    }
    const nextImage = new window.Image();
    nextImage.onload = () => setImage(nextImage);
    nextImage.src = imageUrl;
  }, [imageUrl]);

  const fit = useMemo(() => {
    const padding = 28;
    const pixelsPerMetre = Math.max(
      0.01,
      Math.min(
        (size.width - padding * 2) / bounds.width,
        (size.height - padding * 2) / bounds.height
      )
    );
    return {
      scale: (pixelsPerMetre * zoom) / WORLD_PIXELS_PER_METRE,
      x: (size.width - bounds.width * pixelsPerMetre) / 2 + pan.x,
      y: (size.height - bounds.height * pixelsPerMetre) / 2 + pan.y,
    };
  }, [bounds, pan, size, zoom]);

  /** Resets the canvas zoom and pan to the fitted plan view. */
  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  /** Converts the current stage pointer position into a plan position in metres. */
  const pointerToWorld = (stage: Konva.Stage): Position | null => {
    const point = stage.getRelativePointerPosition();
    if (!point) return null;
    const world = {
      x: point.x / WORLD_PIXELS_PER_METRE,
      y: point.y / WORLD_PIXELS_PER_METRE,
    };
    return mode === "calibrating"
      ? {
          x: Math.max(0, Math.min(bounds.width, world.x)),
          y: Math.max(0, Math.min(bounds.height, world.y)),
        }
      : snapPoint(world, plan.grid, bounds);
  };

  const verticalLines = Math.floor(bounds.width / plan.grid) + 1;
  const horizontalLines = Math.floor(bounds.height / plan.grid) + 1;
  const worldWidth = bounds.width * WORLD_PIXELS_PER_METRE;
  const worldHeight = bounds.height * WORLD_PIXELS_PER_METRE;
  const isMaxZoom = zoom >= MAX_ZOOM;
  const isZoomedIn = zoom > FIT_ZOOM;
  const cropButtonLabel = isZoomedIn ? "Zoom out to use crop" : "Crop image";
  const minCropWidth = Math.min(MIN_CROP_METRES, bounds.width);
  const minCropHeight = Math.min(MIN_CROP_METRES, bounds.height);
  const removedNodeCount = crop
    ? plan.nodes.filter(
        node =>
          node.position.x < crop.x - CROP_EPSILON ||
          node.position.x > crop.x + crop.width + CROP_EPSILON ||
          node.position.y < crop.y - CROP_EPSILON ||
          node.position.y > crop.y + crop.height + CROP_EPSILON
      ).length
    : 0;

  /** Starts cropping with an inset, grid-aligned area. */
  const startCrop = () => {
    const snapEdge = (value: number, limit: number) =>
      clamp(snapToGrid(value, plan.grid), 0, limit);
    const x = snapEdge(bounds.width * 0.1, bounds.width - minCropWidth);
    const y = snapEdge(bounds.height * 0.1, bounds.height - minCropHeight);
    setCrop({
      x,
      y,
      width: Math.max(
        minCropWidth,
        snapEdge(bounds.width * 0.8, bounds.width - x)
      ),
      height: Math.max(
        minCropHeight,
        snapEdge(bounds.height * 0.8, bounds.height - y)
      ),
    });
  };

  /** Returns the crop area after dragging one corner to a point, snapped to the grid. */
  const resizeCrop = (
    current: CropRect,
    corner: CropCorner,
    point: Position
  ): CropRect => {
    const right = current.x + current.width;
    const bottom = current.y + current.height;
    let left = current.x;
    let top = current.y;
    let nextRight = right;
    let nextBottom = bottom;
    if (corner.includes("l")) {
      left = clamp(snapToGrid(point.x, plan.grid), 0, right - minCropWidth);
    } else {
      nextRight = clamp(
        snapToGrid(point.x, plan.grid),
        left + minCropWidth,
        bounds.width
      );
    }
    if (corner.includes("t")) {
      top = clamp(snapToGrid(point.y, plan.grid), 0, bottom - minCropHeight);
    } else {
      nextBottom = clamp(
        snapToGrid(point.y, plan.grid),
        top + minCropHeight,
        bounds.height
      );
    }
    return {
      x: left,
      y: top,
      width: nextRight - left,
      height: nextBottom - top,
    };
  };

  /** Applies the crop through the planner, then returns the view to its default state. */
  const applyCrop = async () => {
    if (!crop || isApplyingCrop) return;
    setIsApplyingCrop(true);
    const applied = await onCrop(crop, imageRotation);
    setIsApplyingCrop(false);
    if (applied) {
      setCrop(null);
      setImageRotation(0);
      resetView();
    }
  };

  return (
    <div>
      <div className={irrigationCanvasStyles.toolbar}>
        <div
          className={irrigationCanvasStyles.controls}
          aria-label="Canvas history controls"
        >
          <button
            type="button"
            className={cn(
              buttonStyles.tertiary,
              irrigationCanvasStyles.tooltipButton
            )}
            disabled={!canUndo || Boolean(crop)}
            onClick={onUndo}
            aria-label="Undo"
          >
            <Undo2 className="h-6 w-6" aria-hidden="true" />
            <span className={irrigationCanvasStyles.tooltip} aria-hidden="true">
              Undo
            </span>
          </button>
          <button
            type="button"
            className={cn(
              buttonStyles.tertiary,
              irrigationCanvasStyles.tooltipButton
            )}
            disabled={!canRedo || Boolean(crop)}
            onClick={onRedo}
            aria-label="Redo"
          >
            <Redo2 className="h-6 w-6" aria-hidden="true" />
            <span className={irrigationCanvasStyles.tooltip} aria-hidden="true">
              Redo
            </span>
          </button>
        </div>
        <div
          className={irrigationCanvasStyles.controls}
          aria-label="Canvas view controls"
        >
          {crop ? (
            <>
              <button
                type="button"
                className={cn(
                  buttonStyles.primary,
                  irrigationCanvasStyles.tooltipButton
                )}
                disabled={isApplyingCrop}
                onClick={() => void applyCrop()}
                aria-label="Apply crop"
              >
                <Check className="h-6 w-6" aria-hidden="true" />
                <span
                  className={irrigationCanvasStyles.tooltip}
                  aria-hidden="true"
                >
                  Apply crop
                </span>
              </button>
              <button
                type="button"
                className={cn(
                  buttonStyles.danger,
                  irrigationCanvasStyles.tooltipButton
                )}
                disabled={isApplyingCrop}
                onClick={() => setCrop(null)}
                aria-label="Cancel crop"
              >
                <X className="h-6 w-6" aria-hidden="true" />
                <span
                  className={irrigationCanvasStyles.tooltip}
                  aria-hidden="true"
                >
                  Cancel crop
                </span>
              </button>
            </>
          ) : (
            <button
              type="button"
              className={cn(
                buttonStyles.tertiary,
                irrigationCanvasStyles.tooltipButton
              )}
              disabled={!plan.yardImage?.calibration || isZoomedIn}
              onClick={startCrop}
              aria-label={cropButtonLabel}
            >
              <Crop className="h-6 w-6" aria-hidden="true" />
              <span
                className={irrigationCanvasStyles.tooltip}
                aria-hidden="true"
              >
                {cropButtonLabel}
              </span>
            </button>
          )}
          <button
            type="button"
            className={cn(
              buttonStyles.tertiary,
              irrigationCanvasStyles.tooltipButton
            )}
            onClick={resetView}
            aria-label="Fit"
          >
            <Expand className="h-6 w-6" aria-hidden="true" />
            <span className={irrigationCanvasStyles.tooltip} aria-hidden="true">
              Fit
            </span>
          </button>
          <button
            type="button"
            className={cn(
              buttonStyles.tertiary,
              irrigationCanvasStyles.tooltipButton
            )}
            onClick={() =>
              setZoom(value => Math.max(MIN_ZOOM, value - ZOOM_STEP))
            }
            aria-label="Zoom out"
          >
            <ZoomOut className="h-6 w-6" aria-hidden="true" />
            <span className={irrigationCanvasStyles.tooltip} aria-hidden="true">
              Zoom out
            </span>
          </button>
          <button
            type="button"
            className={cn(
              buttonStyles.tertiary,
              irrigationCanvasStyles.tooltipButton
            )}
            onClick={() =>
              setZoom(value => Math.min(MAX_ZOOM, value + ZOOM_STEP))
            }
            disabled={isMaxZoom}
            aria-label="Zoom in"
          >
            <ZoomIn className="h-6 w-6" aria-hidden="true" />
            <span className={irrigationCanvasStyles.tooltip} aria-hidden="true">
              Zoom in
            </span>
          </button>
          <button
            type="button"
            className={cn(
              buttonStyles.tertiary,
              irrigationCanvasStyles.tooltipButton
            )}
            onClick={() => setImageRotation(value => value - 5)}
            aria-label="Rotate image counterclockwise"
          >
            <RotateCcw className="h-6 w-6" aria-hidden="true" />
            <span className={irrigationCanvasStyles.tooltip} aria-hidden="true">
              Rotate image counterclockwise
            </span>
          </button>
          <button
            type="button"
            className={cn(
              buttonStyles.tertiary,
              irrigationCanvasStyles.tooltipButton
            )}
            onClick={() => setImageRotation(value => value + 5)}
            aria-label="Rotate image clockwise"
          >
            <RotateCw className="h-6 w-6" aria-hidden="true" />
            <span className={irrigationCanvasStyles.tooltip} aria-hidden="true">
              Rotate image clockwise
            </span>
          </button>
        </div>
      </div>

      {isMaxZoom && (
        <p className={irrigationCanvasStyles.notice} role="status">
          <AlertTriangle
            className={irrigationCanvasStyles.noticeIcon}
            aria-hidden="true"
          />
          <span>Maximum zoom reached. Crop the image to zoom in further.</span>
        </p>
      )}
      {cropError && (
        <p className={irrigationCanvasStyles.notice} role="alert">
          <AlertTriangle
            className={irrigationCanvasStyles.noticeIcon}
            aria-hidden="true"
          />
          <span>{cropError}</span>
        </p>
      )}
      {crop && (
        <p className={irrigationCanvasStyles.notice} role="status">
          <AlertTriangle
            className={irrigationCanvasStyles.noticeIcon}
            aria-hidden="true"
          />
          <span>
            Drag the box or its corners to choose the area to keep, then apply
            the crop.
            {removedNodeCount > 0 &&
              ` ${removedNodeCount} piece${removedNodeCount === 1 ? "" : "s"} of equipment outside this area will be removed.`}
          </span>
        </p>
      )}

      <div ref={hostRef} className={irrigationCanvasStyles.shell}>
        <Stage
          width={size.width}
          height={size.height}
          scaleX={fit.scale}
          scaleY={fit.scale}
          x={fit.x}
          y={fit.y}
          draggable={mode === "idle" && !crop}
          onDragEnd={event => {
            const stage = event.target as Konva.Stage;
            setPan({
              x: stage.x() - (fit.x - pan.x),
              y: stage.y() - (fit.y - pan.y),
            });
          }}
          onClick={event => {
            if (
              event.target !== event.currentTarget &&
              event.target.name() !== "yard-background"
            )
              return;
            const point = pointerToWorld(event.target.getStage()!);
            if (point) onBackgroundPoint(point);
          }}
          onTap={event => {
            if (
              event.target !== event.currentTarget &&
              event.target.name() !== "yard-background"
            )
              return;
            const point = pointerToWorld(event.target.getStage()!);
            if (point) onBackgroundPoint(point);
          }}
          aria-label="Irrigation layout canvas"
          role="application"
        >
          <Layer listening={false}>
            <Rect
              name="yard-background"
              width={worldWidth}
              height={worldHeight}
              fill="#eef3e6"
              listening
            />
            {image && (
              <Group
                clipX={0}
                clipY={0}
                clipWidth={worldWidth}
                clipHeight={worldHeight}
                listening={false}
              >
                <KonvaImage
                  image={image}
                  x={worldWidth / 2}
                  y={worldHeight / 2}
                  width={worldWidth}
                  height={worldHeight}
                  offsetX={worldWidth / 2}
                  offsetY={worldHeight / 2}
                  rotation={imageRotation}
                  opacity={0.62}
                  listening={false}
                />
              </Group>
            )}
            {Array.from(
              { length: Math.min(verticalLines, 400) },
              (_, index) => (
                <Line
                  key={`vertical-${index}`}
                  points={[
                    index * plan.grid * WORLD_PIXELS_PER_METRE,
                    0,
                    index * plan.grid * WORLD_PIXELS_PER_METRE,
                    worldHeight,
                  ]}
                  stroke="#607557"
                  strokeWidth={index % 2 === 0 ? 0.7 : 0.35}
                  opacity={0.28}
                />
              )
            )}
            {Array.from(
              { length: Math.min(horizontalLines, 400) },
              (_, index) => (
                <Line
                  key={`horizontal-${index}`}
                  points={[
                    0,
                    index * plan.grid * WORLD_PIXELS_PER_METRE,
                    worldWidth,
                    index * plan.grid * WORLD_PIXELS_PER_METRE,
                  ]}
                  stroke="#607557"
                  strokeWidth={index % 2 === 0 ? 0.7 : 0.35}
                  opacity={0.28}
                />
              )
            )}
          </Layer>

          <Layer listening={!crop}>
            {plan.edges.map(edge => {
              const from = graph.nodesById.get(edge.from);
              const to = graph.nodesById.get(edge.to);
              if (!from || !to) return null;
              const selected =
                selection?.kind === "edge" && selection.id === edge.id;
              return (
                <Group
                  key={edge.id}
                  onClick={event => {
                    event.cancelBubble = true;
                    onSelectEdge(edge.id);
                  }}
                >
                  <Line
                    points={[
                      from.position.x * WORLD_PIXELS_PER_METRE,
                      from.position.y * WORLD_PIXELS_PER_METRE,
                      to.position.x * WORLD_PIXELS_PER_METRE,
                      to.position.y * WORLD_PIXELS_PER_METRE,
                    ]}
                    stroke={selected ? "#7c3aed" : "#665e53"}
                    strokeWidth={
                      selected ? 6 : Math.max(2.5, edge.diameter / 5)
                    }
                    lineCap="round"
                    hitStrokeWidth={14}
                  />
                  <Text
                    text={`${distanceMetres(from.position, to.position).toFixed(2)} m`}
                    x={
                      ((from.position.x + to.position.x) *
                        WORLD_PIXELS_PER_METRE) /
                        2 -
                      24
                    }
                    y={
                      ((from.position.y + to.position.y) *
                        WORLD_PIXELS_PER_METRE) /
                        2 -
                      18
                    }
                    width={48}
                    align="center"
                    fontSize={12}
                    fontStyle="bold"
                    fill={selected ? "#7c3aed" : "#374151"}
                    listening={false}
                  />
                </Group>
              );
            })}
          </Layer>

          <Layer listening={!crop}>
            {plan.nodes.map(node => {
              const style = nodeStyles[node.kind];
              const selected =
                selection?.kind === "node" && selection.id === node.id;
              const pending = connectingFrom === node.id;
              return (
                <Group
                  key={node.id}
                  x={node.position.x * WORLD_PIXELS_PER_METRE}
                  y={node.position.y * WORLD_PIXELS_PER_METRE}
                  draggable
                  onDragStart={event => {
                    event.cancelBubble = true;
                  }}
                  onDragEnd={event => {
                    event.cancelBubble = true;
                    const position = event.target.position();
                    onMoveNode(
                      node.id,
                      snapPoint(
                        {
                          x: position.x / WORLD_PIXELS_PER_METRE,
                          y: position.y / WORLD_PIXELS_PER_METRE,
                        },
                        plan.grid,
                        bounds
                      )
                    );
                  }}
                  onClick={event => {
                    event.cancelBubble = true;
                    if (connectingFrom && connectingFrom !== node.id)
                      onConnectNode(node.id);
                    else onSelectNode(node.id);
                  }}
                  onTap={event => {
                    event.cancelBubble = true;
                    if (connectingFrom && connectingFrom !== node.id)
                      onConnectNode(node.id);
                    else onSelectNode(node.id);
                  }}
                >
                  <Circle
                    radius={
                      style.radius * WORLD_PIXELS_PER_METRE + (selected ? 3 : 0)
                    }
                    fill={style.fill}
                    stroke={
                      pending ? "#f97316" : selected ? "#7c3aed" : "#ffffff"
                    }
                    strokeWidth={pending || selected ? 4 : 2}
                    shadowColor="rgba(0,0,0,0.3)"
                    shadowBlur={5}
                  />
                  <Text
                    text={style.symbol}
                    x={-8}
                    y={-7}
                    width={16}
                    align="center"
                    fontSize={16}
                    fontStyle="bold"
                    fill="#ffffff"
                    listening={false}
                  />
                  <Text
                    text={node.label}
                    x={-45}
                    y={style.radius * WORLD_PIXELS_PER_METRE + 5}
                    width={90}
                    align="center"
                    fontSize={12}
                    fill="#292524"
                    listening={false}
                  />
                </Group>
              );
            })}
            {calibrationPoints.map((point, index) => (
              <Group
                key={`${point.x}-${point.y}-${index}`}
                x={point.x * WORLD_PIXELS_PER_METRE}
                y={point.y * WORLD_PIXELS_PER_METRE}
                listening={false}
              >
                <Circle
                  radius={10}
                  fill="#f97316"
                  stroke="#ffffff"
                  strokeWidth={3}
                />
                <Text
                  text={`${index + 1}`}
                  x={-5}
                  y={-6}
                  fontSize={12}
                  fontStyle="bold"
                  fill="#ffffff"
                />
              </Group>
            ))}
          </Layer>
          {crop && (
            <Layer>
              <Rect
                width={worldWidth}
                height={crop.y * WORLD_PIXELS_PER_METRE}
                fill="rgba(0,0,0,0.5)"
                listening={false}
              />
              <Rect
                y={(crop.y + crop.height) * WORLD_PIXELS_PER_METRE}
                width={worldWidth}
                height={Math.max(
                  0,
                  worldHeight - (crop.y + crop.height) * WORLD_PIXELS_PER_METRE
                )}
                fill="rgba(0,0,0,0.5)"
                listening={false}
              />
              <Rect
                y={crop.y * WORLD_PIXELS_PER_METRE}
                width={crop.x * WORLD_PIXELS_PER_METRE}
                height={crop.height * WORLD_PIXELS_PER_METRE}
                fill="rgba(0,0,0,0.5)"
                listening={false}
              />
              <Rect
                x={(crop.x + crop.width) * WORLD_PIXELS_PER_METRE}
                y={crop.y * WORLD_PIXELS_PER_METRE}
                width={Math.max(
                  0,
                  worldWidth - (crop.x + crop.width) * WORLD_PIXELS_PER_METRE
                )}
                height={crop.height * WORLD_PIXELS_PER_METRE}
                fill="rgba(0,0,0,0.5)"
                listening={false}
              />
              <Rect
                x={crop.x * WORLD_PIXELS_PER_METRE}
                y={crop.y * WORLD_PIXELS_PER_METRE}
                width={crop.width * WORLD_PIXELS_PER_METRE}
                height={crop.height * WORLD_PIXELS_PER_METRE}
                fill="rgba(255,255,255,0.01)"
                stroke="#f97316"
                strokeWidth={2}
                strokeScaleEnabled={false}
                draggable
                onDragMove={event => {
                  event.cancelBubble = true;
                  const x = clamp(
                    snapToGrid(
                      event.target.x() / WORLD_PIXELS_PER_METRE,
                      plan.grid
                    ),
                    0,
                    bounds.width - crop.width
                  );
                  const y = clamp(
                    snapToGrid(
                      event.target.y() / WORLD_PIXELS_PER_METRE,
                      plan.grid
                    ),
                    0,
                    bounds.height - crop.height
                  );
                  event.target.position({
                    x: x * WORLD_PIXELS_PER_METRE,
                    y: y * WORLD_PIXELS_PER_METRE,
                  });
                  setCrop({ ...crop, x, y });
                }}
                onDragEnd={event => {
                  event.cancelBubble = true;
                }}
              />
              {CROP_CORNERS.map(corner => {
                const cornerX = corner.includes("l")
                  ? crop.x
                  : crop.x + crop.width;
                const cornerY = corner.includes("t")
                  ? crop.y
                  : crop.y + crop.height;
                return (
                  <Circle
                    key={corner}
                    x={cornerX * WORLD_PIXELS_PER_METRE}
                    y={cornerY * WORLD_PIXELS_PER_METRE}
                    radius={CROP_HANDLE_SCREEN_PX / fit.scale}
                    fill="#f97316"
                    stroke="#ffffff"
                    strokeWidth={2}
                    strokeScaleEnabled={false}
                    draggable
                    onDragMove={event => {
                      event.cancelBubble = true;
                      const next = resizeCrop(crop, corner, {
                        x: event.target.x() / WORLD_PIXELS_PER_METRE,
                        y: event.target.y() / WORLD_PIXELS_PER_METRE,
                      });
                      event.target.position({
                        x:
                          (corner.includes("l")
                            ? next.x
                            : next.x + next.width) * WORLD_PIXELS_PER_METRE,
                        y:
                          (corner.includes("t")
                            ? next.y
                            : next.y + next.height) * WORLD_PIXELS_PER_METRE,
                      });
                      setCrop(next);
                    }}
                    onDragEnd={event => {
                      event.cancelBubble = true;
                    }}
                  />
                );
              })}
            </Layer>
          )}
        </Stage>
      </div>
    </div>
  );
}
