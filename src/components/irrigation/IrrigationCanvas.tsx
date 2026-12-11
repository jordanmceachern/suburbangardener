/* eslint-disable prettier/prettier */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Circle, Group, Image as KonvaImage, Layer, Line, Rect, Stage, Text } from "react-konva";
import type Konva from "konva";
import { buildGraphIndex } from "@/lib/irrigation/graph";
import { distanceM, getPlanBoundsM, snapPointM } from "@/lib/irrigation/units";
import { irrigationButtonStyles } from "@/lib/tailwind";
import type { PlannerMode } from "@/lib/irrigation/plannerReducer";
import type {
  IrrigationPlan,
  PipeNode,
  PlannerSelection,
  PointM,
} from "@/lib/irrigation/types";

const WORLD_PIXELS_PER_METRE = 40;

interface IrrigationCanvasProps {
  plan: IrrigationPlan;
  imageUrl: string | null;
  mode: PlannerMode;
  selection: PlannerSelection;
  connectingFrom: string | null;
  calibrationPoints: PointM[];
  onBackgroundPoint: (_pointM: PointM) => void;
  onMoveNode: (_nodeId: string, _positionM: PointM) => void;
  onSelectNode: (_nodeId: string) => void;
  onSelectEdge: (_edgeId: string) => void;
  onConnectNode: (_nodeId: string) => void;
}

const nodeStyles: Record<PipeNode["kind"], { fill: string; radius: number; symbol: string }> = {
  source: { fill: "#2563eb", radius: 0.28, symbol: "W" },
  joint: { fill: "#6b7280", radius: 0.18, symbol: "+" },
  head: { fill: "#15803d", radius: 0.23, symbol: "S" },
};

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
  const boundsM = useMemo(() => getPlanBoundsM(plan), [plan]);
  const graph = useMemo(() => buildGraphIndex(plan), [plan]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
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
        (size.width - padding * 2) / boundsM.widthM,
        (size.height - padding * 2) / boundsM.heightM
      )
    );
    return {
      scale: (pixelsPerMetre * zoom) / WORLD_PIXELS_PER_METRE,
      x: (size.width - boundsM.widthM * pixelsPerMetre) / 2 + pan.x,
      y: (size.height - boundsM.heightM * pixelsPerMetre) / 2 + pan.y,
    };
  }, [boundsM, pan, size, zoom]);

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const pointerToWorld = (stage: Konva.Stage): PointM | null => {
    const point = stage.getRelativePointerPosition();
    if (!point) return null;
    const world = {
      xM: point.x / WORLD_PIXELS_PER_METRE,
      yM: point.y / WORLD_PIXELS_PER_METRE,
    };
    return mode === "calibrating"
      ? { xM: Math.max(0, Math.min(boundsM.widthM, world.xM)), yM: Math.max(0, Math.min(boundsM.heightM, world.yM)) }
      : snapPointM(world, plan.gridM, boundsM);
  };

  const verticalLines = Math.floor(boundsM.widthM / plan.gridM) + 1;
  const horizontalLines = Math.floor(boundsM.heightM / plan.gridM) + 1;
  const worldWidth = boundsM.widthM * WORLD_PIXELS_PER_METRE;
  const worldHeight = boundsM.heightM * WORLD_PIXELS_PER_METRE;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-base text-stone-600 dark:text-stone-300">
          {mode === "calibrating"
            ? "Click two points on the image to set a known distance."
            : connectingFrom
              ? "Choose another piece of equipment to finish the pipe."
              : "Drag equipment to move it. The plan snaps to the selected grid."}
        </p>
        <div className="flex gap-2" aria-label="Canvas view controls">
          <button type="button" className={irrigationButtonStyles.tertiary} onClick={() => setZoom((value) => Math.max(0.5, value - 0.25))}>
            Zoom out
          </button>
          <button type="button" className={irrigationButtonStyles.tertiary} onClick={resetView}>
            Fit
          </button>
          <button type="button" className={irrigationButtonStyles.tertiary} onClick={() => setZoom((value) => Math.min(3, value + 0.25))}>
            Zoom in
          </button>
        </div>
      </div>

      <div ref={hostRef} className="overflow-hidden rounded-2xl border border-stone-300 bg-stone-100 shadow-inner dark:border-stone-700 dark:bg-stone-950">
        <Stage
          width={size.width}
          height={size.height}
          scaleX={fit.scale}
          scaleY={fit.scale}
          x={fit.x}
          y={fit.y}
          draggable={mode === "idle"}
          onDragEnd={(event) => {
            const stage = event.target as Konva.Stage;
            setPan({ x: stage.x() - (fit.x - pan.x), y: stage.y() - (fit.y - pan.y) });
          }}
          onClick={(event) => {
            if (event.target !== event.currentTarget && event.target.name() !== "yard-background") return;
            const point = pointerToWorld(event.target.getStage()!);
            if (point) onBackgroundPoint(point);
          }}
          onTap={(event) => {
            if (event.target !== event.currentTarget && event.target.name() !== "yard-background") return;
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
            {Array.from({ length: Math.min(verticalLines, 400) }, (_, index) => (
              <Line
                key={`vertical-${index}`}
                points={[index * plan.gridM * WORLD_PIXELS_PER_METRE, 0, index * plan.gridM * WORLD_PIXELS_PER_METRE, worldHeight]}
                stroke="#607557"
                strokeWidth={index % 2 === 0 ? 0.7 : 0.35}
                opacity={0.28}
              />
            ))}
            {Array.from({ length: Math.min(horizontalLines, 400) }, (_, index) => (
              <Line
                key={`horizontal-${index}`}
                points={[0, index * plan.gridM * WORLD_PIXELS_PER_METRE, worldWidth, index * plan.gridM * WORLD_PIXELS_PER_METRE]}
                stroke="#607557"
                strokeWidth={index % 2 === 0 ? 0.7 : 0.35}
                opacity={0.28}
              />
            ))}
          </Layer>

          <Layer>
            {plan.edges.map((edge) => {
              const from = graph.nodesById.get(edge.from);
              const to = graph.nodesById.get(edge.to);
              if (!from || !to) return null;
              const selected = selection?.kind === "edge" && selection.id === edge.id;
              return (
                <Group
                  key={edge.id}
                  onClick={(event) => {
                    event.cancelBubble = true;
                    onSelectEdge(edge.id);
                  }}
                >
                  <Line
                    points={[
                      from.positionM.xM * WORLD_PIXELS_PER_METRE,
                      from.positionM.yM * WORLD_PIXELS_PER_METRE,
                      to.positionM.xM * WORLD_PIXELS_PER_METRE,
                      to.positionM.yM * WORLD_PIXELS_PER_METRE,
                    ]}
                    stroke={selected ? "#7c3aed" : "#665e53"}
                    strokeWidth={selected ? 6 : Math.max(2.5, edge.diameterMm / 5)}
                    lineCap="round"
                    hitStrokeWidth={14}
                  />
                  <Text
                    text={`${distanceM(from.positionM, to.positionM).toFixed(2)} m`}
                    x={(from.positionM.xM + to.positionM.xM) * WORLD_PIXELS_PER_METRE / 2 - 24}
                    y={(from.positionM.yM + to.positionM.yM) * WORLD_PIXELS_PER_METRE / 2 - 18}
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
            {plan.nodes.map((node) => {
              const style = nodeStyles[node.kind];
              const selected = selection?.kind === "node" && selection.id === node.id;
              const pending = connectingFrom === node.id;
              return (
                <Group
                  key={node.id}
                  x={node.positionM.xM * WORLD_PIXELS_PER_METRE}
                  y={node.positionM.yM * WORLD_PIXELS_PER_METRE}
                  draggable
                  onDragStart={(event) => {
                    event.cancelBubble = true;
                  }}
                  onDragEnd={(event) => {
                    event.cancelBubble = true;
                    const position = event.target.position();
                    onMoveNode(
                      node.id,
                      snapPointM(
                        {
                          xM: position.x / WORLD_PIXELS_PER_METRE,
                          yM: position.y / WORLD_PIXELS_PER_METRE,
                        },
                        plan.gridM,
                        boundsM
                      )
                    );
                  }}
                  onClick={(event) => {
                    event.cancelBubble = true;
                    if (connectingFrom && connectingFrom !== node.id) onConnectNode(node.id);
                    else onSelectNode(node.id);
                  }}
                  onTap={(event) => {
                    event.cancelBubble = true;
                    if (connectingFrom && connectingFrom !== node.id) onConnectNode(node.id);
                    else onSelectNode(node.id);
                  }}
                >
                  <Circle
                    radius={style.radius * WORLD_PIXELS_PER_METRE + (selected ? 3 : 0)}
                    fill={style.fill}
                    stroke={pending ? "#f97316" : selected ? "#7c3aed" : "#ffffff"}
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
                key={`${point.xM}-${point.yM}-${index}`}
                x={point.xM * WORLD_PIXELS_PER_METRE}
                y={point.yM * WORLD_PIXELS_PER_METRE}
                listening={false}
              >
                <Circle radius={10} fill="#f97316" stroke="#ffffff" strokeWidth={3} />
                <Text text={`${index + 1}`} x={-5} y={-6} fontSize={12} fontStyle="bold" fill="#ffffff" />
              </Group>
            ))}
          </Layer>
        </Stage>
      </div>
    </div>
  );
}
