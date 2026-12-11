/* eslint-disable prettier/prettier */
"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { validateGraph } from "@/lib/irrigation/graph";
import {
  createPlannerState,
  plannerReducer,
  type PlannerMode,
} from "@/lib/irrigation/plannerReducer";
import type { ImagePointPx, PipeEdge, PipeNode, PointM } from "@/lib/irrigation/types";
import { createEmptyPlan } from "@/lib/irrigation/types";
import {
  createImageCalibration,
  distanceM,
  formatMetres,
  getPlanBoundsM,
  snapPointM,
} from "@/lib/irrigation/units";
import { validateImageUpload } from "@/lib/imageUpload";
import { useAuth } from "@/lib/auth-nextauth";
import { irrigationButtonStyles } from "@/lib/tailwind";

const IrrigationCanvas = dynamic(() => import("./IrrigationCanvas"), { ssr: false });

const createId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;

function pointToImagePixel(
  pointM: PointM,
  boundsM: { widthM: number; heightM: number },
  widthPx: number,
  heightPx: number
): ImagePointPx {
  return {
    xPx: (pointM.xM / boundsM.widthM) * widthPx,
    yPx: (pointM.yM / boundsM.heightM) * heightPx,
  };
}

function addCount(label: string, nodes: PipeNode[]) {
  return `${label} ${nodes.filter((node) => node.label.startsWith(label)).length + 1}`;
}

export default function IrrigationPlanner() {
  const [state, dispatch] = useReducer(plannerReducer, undefined, () =>
    createPlannerState(createEmptyPlan())
  );
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [savedImageUrl, setSavedImageUrl] = useState<string | null>(null);
  const [isSavingImage, setIsSavingImage] = useState(false);
  const [imageSaveError, setImageSaveError] = useState("");
  const [imageError, setImageError] = useState("");
  const [calibrationPoints, setCalibrationPoints] = useState<PointM[]>([]);
  const [knownDistanceM, setKnownDistanceM] = useState("5");
  const [calibrationError, setCalibrationError] = useState("");
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const objectUrlRef = useRef<string | null>(null);
  const plan = state.present;
  const boundsM = useMemo(() => getPlanBoundsM(plan), [plan]);
  const diagnostics = useMemo(() => validateGraph(plan), [plan]);
  const selectedNode =
    state.selection?.kind === "node"
      ? plan.nodes.find((node) => node.id === state.selection?.id)
      : undefined;
  const selectedEdge =
    state.selection?.kind === "edge"
      ? plan.edges.find((edge) => edge.id === state.selection?.id)
      : undefined;

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const selectFile = (file: File | undefined) => {
    const validationError = validateImageUpload(file);
    if (validationError) {
      setImageError(validationError);
      return;
    }
    const nextUrl = URL.createObjectURL(file!);
    const preview = new window.Image();
    preview.onload = () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = nextUrl;
      setImageUrl(nextUrl);
      setImageFile(file!);
      setSavedImageUrl(null);
      setImageSaveError("");
      setImageError("");
      setCalibrationPoints([]);
      setCalibrationError("");
      dispatch({
        type: "set-yard-image",
        image: {
          fileName: file!.name,
          naturalWidthPx: preview.naturalWidth,
          naturalHeightPx: preview.naturalHeight,
          calibration: null,
        },
      });
    };
    preview.onerror = () => {
      URL.revokeObjectURL(nextUrl);
      setImageError("The selected image could not be read. Try a PNG, JPG, or WebP image.");
    };
    preview.src = nextUrl;
  };

  const setMode = (mode: PlannerMode) => dispatch({ type: "set-mode", mode });

  const saveImageToCloudinary = async () => {
    if (!isAuthenticated || !imageFile || isSavingImage) return;

    setIsSavingImage(true);
    setImageSaveError("");
    try {
      const formData = new FormData();
      formData.append("file", imageFile);
      const response = await fetch("/api/irrigation/image", {
        method: "POST",
        body: formData,
      });
      const result = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !result.url) {
        throw new Error(result.error || "Unable to save the yard image.");
      }
      setSavedImageUrl(result.url);
    } catch (error) {
      setImageSaveError(
        error instanceof Error ? error.message : "Unable to save the yard image."
      );
    } finally {
      setIsSavingImage(false);
    }
  };

  const placeAt = (pointM: PointM) => {
    if (state.mode === "calibrating") {
      setCalibrationPoints((points) => [...points.slice(-1), pointM]);
      setCalibrationError("");
      return;
    }
    if (state.mode === "placing-source") {
      if (plan.nodes.some((node) => node.kind === "source")) return;
      dispatch({
        type: "add-node",
        node: {
          id: createId("source"),
          kind: "source",
          label: "Water source",
          positionM: snapPointM(pointM, plan.gridM, boundsM),
        },
      });
      return;
    }
    if (state.mode === "placing-joint") {
      dispatch({
        type: "add-node",
        node: {
          id: createId("joint"),
          kind: "joint",
          label: addCount("Joint", plan.nodes),
          positionM: snapPointM(pointM, plan.gridM, boundsM),
        },
      });
      return;
    }
    if (state.mode === "placing-head") {
      dispatch({
        type: "add-node",
        node: {
          id: createId("head"),
          kind: "head",
          label: addCount("Sprinkler", plan.nodes),
          demandLpm: 8,
          positionM: snapPointM(pointM, plan.gridM, boundsM),
        },
      });
    }
  };

  const completeCalibration = () => {
    const yardImage = plan.yardImage;
    if (!yardImage || calibrationPoints.length !== 2) {
      setCalibrationError("Choose exactly two calibration points on the image.");
      return;
    }
    try {
      const first = pointToImagePixel(
        calibrationPoints[0],
        plan.fallbackBoundsM,
        yardImage.naturalWidthPx,
        yardImage.naturalHeightPx
      );
      const second = pointToImagePixel(
        calibrationPoints[1],
        plan.fallbackBoundsM,
        yardImage.naturalWidthPx,
        yardImage.naturalHeightPx
      );
      const calibration = createImageCalibration(first, second, Number(knownDistanceM));
      dispatch({
        type: "set-yard-image",
        image: { ...yardImage, calibration },
      });
      dispatch({ type: "set-mode", mode: "idle" });
      setCalibrationPoints([]);
      setCalibrationError("");
    } catch (error) {
      setCalibrationError(error instanceof Error ? error.message : "Calibration failed.");
    }
  };

  const connectTo = (nodeId: string) => {
    if (!state.connectingFrom || state.connectingFrom === nodeId) return;
    const edge: PipeEdge = {
      id: createId("pipe"),
      from: state.connectingFrom,
      to: nodeId,
      diameterMm: 20,
      material: "PVC",
    };
    const exists = plan.edges.some(
      (candidate) =>
        (candidate.from === edge.from && candidate.to === edge.to) ||
        (candidate.from === edge.to && candidate.to === edge.from)
    );
    if (exists) {
      dispatch({ type: "cancel" });
      return;
    }
    dispatch({ type: "add-edge", edge });
  };

  const totalPipeLength = plan.edges.reduce((total, edge) => {
    const from = plan.nodes.find((node) => node.id === edge.from);
    const to = plan.nodes.find((node) => node.id === edge.to);
    return from && to ? total + distanceM(from.positionM, to.positionM) : total;
  }, 0);

  const deleteSelection = () => {
    if (!state.selection) return;
    if (state.selection.kind === "node") {
      dispatch({ type: "delete-node", nodeId: state.selection.id });
    } else {
      dispatch({ type: "delete-edge", edgeId: state.selection.id });
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-stone-200 bg-white/90 p-4 shadow-sm dark:border-stone-700 dark:bg-stone-900/90">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-stone-900 dark:text-stone-100">Yard plan</h2>
            <p className="mt-1 max-w-2xl text-base text-stone-600 dark:text-stone-300">
              Upload a yard sketch or aerial image, then set the scale with two points and a known distance.
              The image stays in this browser session.
            </p>
          </div>
          <label className="block">
            <span className="mb-1 block text-base font-medium text-stone-700 dark:text-stone-200">Yard image</span>
            <input
              className="block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
              type="file"
              accept="image/*"
              onChange={(event) => selectFile(event.target.files?.[0])}
            />
          </label>
        </div>
        {imageFile && !isAuthLoading && isAuthenticated && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className={irrigationButtonStyles.secondary}
              disabled={isSavingImage}
              onClick={saveImageToCloudinary}
            >
              {isSavingImage ? "Saving image…" : "Save image to Cloudinary"}
            </button>
            {savedImageUrl && (
              <span className="text-base text-green-700 dark:text-green-300" role="status">
                Yard image saved.
              </span>
            )}
          </div>
        )}
        {imageFile && !isAuthLoading && !isAuthenticated && (
          <p className="mt-2 text-base text-stone-500 dark:text-stone-400">
            Sign in to save your yard image to Cloudinary. Local planning does not require an account.
          </p>
        )}
        {imageSaveError && (
          <p className="mt-2 text-base text-red-700 dark:text-red-300" role="alert">
            {imageSaveError}
          </p>
        )}
        {imageError && <p className="mt-2 text-base text-red-700 dark:text-red-300" role="alert">{imageError}</p>}

        {state.mode === "calibrating" && plan.yardImage && (
          <div className="mt-4 rounded-xl bg-orange-50 p-4 dark:bg-orange-950/30">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
              <div className="text-base text-orange-950 dark:text-orange-100">
                <strong>Step 1:</strong> Click the two ends of a known measurement on the image.
                <span className="ml-2">Points selected: {calibrationPoints.length}/2</span>
              </div>
              <label className="text-base text-stone-700 dark:text-stone-200">
                <span className="mr-2 font-medium">Known distance (m)</span>
                <input
                  className="w-28 rounded border border-stone-300 px-2 py-1 dark:border-stone-600 dark:bg-stone-800"
                  type="number"
                  min="0.01"
                  step="0.1"
                  value={knownDistanceM}
                  onChange={(event) => setKnownDistanceM(event.target.value)}
                />
              </label>
              <button type="button" className={irrigationButtonStyles.primary} onClick={completeCalibration}>Apply scale</button>
              <button type="button" className={irrigationButtonStyles.tertiary} onClick={() => setCalibrationPoints([])}>Reset points</button>
            </div>
            {calibrationError && <p className="mt-2 text-base text-red-700 dark:text-red-300" role="alert">{calibrationError}</p>}
          </div>
        )}
      </section>

      <div className="flex flex-wrap gap-2" aria-label="Planner actions">
        <button type="button" className={irrigationButtonStyles.primary} onClick={() => setMode("placing-source")} disabled={plan.nodes.some((node) => node.kind === "source")}>
          Add water source
        </button>
        <button type="button" className={irrigationButtonStyles.tertiary} onClick={() => setMode("placing-joint")}>Add joint</button>
        <button type="button" className={irrigationButtonStyles.tertiary} onClick={() => setMode("placing-head")}>Add sprinkler</button>
        <button type="button" className={irrigationButtonStyles.tertiary} disabled={!selectedNode} onClick={() => selectedNode && dispatch({ type: "begin-connection", nodeId: selectedNode.id })}>
          Connect from selected
        </button>
        <button type="button" className={irrigationButtonStyles.danger} disabled={!state.selection} onClick={deleteSelection}>Delete selected</button>
        <button type="button" className={irrigationButtonStyles.secondary} onClick={() => dispatch({ type: "cancel" })}>Cancel mode</button>
        <button type="button" className={irrigationButtonStyles.tertiary} disabled={state.past.length === 0} onClick={() => dispatch({ type: "undo" })}>Undo</button>
        <button type="button" className={irrigationButtonStyles.tertiary} disabled={state.future.length === 0} onClick={() => dispatch({ type: "redo" })}>Redo</button>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <IrrigationCanvas
          plan={plan}
          imageUrl={imageUrl}
          mode={state.mode}
          selection={state.selection}
          connectingFrom={state.connectingFrom}
          calibrationPoints={calibrationPoints}
          onBackgroundPoint={placeAt}
          onMoveNode={(nodeId, positionM) => dispatch({ type: "move-node", nodeId, positionM })}
          onSelectNode={(nodeId) => dispatch({ type: "select", selection: { kind: "node", id: nodeId } })}
          onSelectEdge={(edgeId) => dispatch({ type: "select", selection: { kind: "edge", id: edgeId } })}
          onConnectNode={connectTo}
        />

        <aside className="space-y-4">
          <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm dark:border-stone-700 dark:bg-stone-900">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">Plan summary</h2>
              <span className="text-base font-semibold text-green-700 dark:text-green-300">{formatMetres(totalPipeLength)}</span>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-base">
              <div><dt className="text-stone-500 dark:text-stone-400">Equipment</dt><dd className="font-medium">{plan.nodes.length}</dd></div>
              <div><dt className="text-stone-500 dark:text-stone-400">Pipes</dt><dd className="font-medium">{plan.edges.length}</dd></div>
              <div><dt className="text-stone-500 dark:text-stone-400">Grid</dt><dd className="font-medium">{plan.gridM} m</dd></div>
              <div><dt className="text-stone-500 dark:text-stone-400">Scale</dt><dd className="font-medium">{plan.yardImage?.calibration ? "Calibrated" : "Not set"}</dd></div>
            </dl>
            <p className="mt-3 text-base text-stone-500 dark:text-stone-400">Measurements are geometric only. No pressure, flow, or installation-compliance calculations are performed.</p>
          </section>

          {(selectedNode || selectedEdge) && (
            <section className="rounded-2xl border border-purple-200 bg-purple-50 p-4 dark:border-purple-800 dark:bg-purple-950/30">
              <h2 className="text-lg font-semibold text-purple-950 dark:text-purple-100">Selected {selectedNode ? selectedNode.kind : "pipe"}</h2>
              {selectedNode && (
                <div className="mt-3 space-y-2 text-base">
                  <label className="block"><span className="mb-1 block font-medium">Label</span><input className="irrigation-input" value={selectedNode.label} onChange={(event) => dispatch({ type: "update-node", node: { ...selectedNode, label: event.target.value } })} /></label>
                  <p>X {selectedNode.positionM.xM.toFixed(2)} m · Y {selectedNode.positionM.yM.toFixed(2)} m</p>
                </div>
              )}
              {selectedEdge && (
                <div className="mt-3 space-y-2 text-base">
                  <label className="block"><span className="mb-1 block font-medium">Diameter (mm)</span><input className="irrigation-input" type="number" min="1" value={selectedEdge.diameterMm} onChange={(event) => dispatch({ type: "update-edge", edge: { ...selectedEdge, diameterMm: Math.max(1, Number(event.target.value)) } })} /></label>
                  <p className="text-base text-purple-800 dark:text-purple-200">Material: {selectedEdge.material}</p>
                </div>
              )}
            </section>
          )}

          <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm dark:border-stone-700 dark:bg-stone-900">
            <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">Layout checks</h2>
            {diagnostics.length === 0 ? (
              <p className="mt-2 text-base text-green-700 dark:text-green-300">No graph issues found.</p>
            ) : (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-base text-amber-800 dark:text-amber-200">
                {diagnostics.map((diagnostic, index) => <li key={`${diagnostic.code}-${index}`}>{diagnostic.message}</li>)}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm dark:border-stone-700 dark:bg-stone-900">
            <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">Equipment</h2>
            <ul className="mt-2 space-y-2">
              {plan.nodes.map((node) => (
                <li key={node.id}>
                  <button type="button" className="irrigation-list-item" onClick={() => dispatch({ type: "select", selection: { kind: "node", id: node.id } })}>
                    <span className="font-medium">{node.label}</span>
                    <span className="text-base text-stone-500 dark:text-stone-400">{node.kind} · {node.positionM.xM.toFixed(1)}, {node.positionM.yM.toFixed(1)} m</span>
                  </button>
                </li>
              ))}
              {plan.nodes.length === 0 && <li className="text-base text-stone-500 dark:text-stone-400">No equipment placed yet.</li>}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
