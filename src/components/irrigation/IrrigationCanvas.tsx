/* eslint-disable prettier/prettier */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  distanceMetres,
  getPlanBounds,
  snapPoint,
} from "@/lib/irrigation/units";
import { buttonStyles, irrigationCanvasStyles } from "@/lib/tailwind";
import type { PlannerMode } from "@/lib/irrigation/plannerReducer";
import type {
  IrrigationPlan,
  PipeNode,
  PlannerSelection,
  Position,
} from "@/lib/irrigation/types";

const WORLD_PIXELS_PER_METRE = 40;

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
  const [pan, setPan] = useState({ x: 0, y: 0 });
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

  return (
    <div>
      <div className={irrigationCanvasStyles.toolbar}>
        <p className={irrigationCanvasStyles.instructions}>
          {mode === "calibrating"
            ? "Click two points on the image to set a known distance."
            : connectingFrom
              ? "Choose another piece of equipment to finish the pipe."
              : "Drag equipment to move it. The plan snaps to the selected grid."}
        </p>
        <div
          className={irrigationCanvasStyles.controls}
          aria-label="Canvas view controls"
        >
          <button
            type="button"
            className={buttonStyles.tertiary}
            onClick={() => setZoom(value => Math.max(0.5, value - 0.25))}
          >
            Zoom out
          </button>
          <button
            type="button"
            className={buttonStyles.tertiary}
            onClick={resetView}
          >
            Fit
          </button>
          <button
            type="button"
            className={buttonStyles.tertiary}
            onClick={() => setZoom(value => Math.min(3, value + 0.25))}
          >
            Zoom in
          </button>
        </div>
      </div>

      <div ref={hostRef} className={irrigationCanvasStyles.shell}>
        <Stage
          width={size.width}
          height={size.height}
          scaleX={fit.scale}
          scaleY={fit.scale}
          x={fit.x}
          y={fit.y}
          draggable={mode === "idle"}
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
              <KonvaImage
                image={image}
                width={worldWidth}
                height={worldHeight}
                opacity={0.62}
                listening={false}
              />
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

          <Layer>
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

          <Layer>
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
        </Stage>
      </div>
    </div>
  );
}
