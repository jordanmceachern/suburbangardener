/* eslint-disable prettier/prettier */
"use client";

import dynamic from "next/dynamic";
import { X, AlertTriangle, Save } from "lucide-react";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import {
  createPlannerState,
  plannerReducer,
  type PlannerMode,
} from "@/lib/irrigation/plannerReducer";
import type {
  ImagePointPx,
  IrrigationPlan,
  PipeEdge,
  PipeNode,
  Position,
} from "@/lib/irrigation/types";
import { createEmptyPlan } from "@/lib/irrigation/types";
import {
  clamp,
  createImageCalibration,
  feetToMetres,
  getPlanBounds,
  snapPoint,
} from "@/lib/irrigation/units";
import { cropImageToBlob } from "@/lib/irrigation/cropImage";
import { validateImageUpload } from "@/lib/imageUpload";
import { useAuth } from "@/lib/auth-nextauth";
import LoadingSpinner from "@/components/LoadingSpinner";
import {
  buttonStyles,
  cn,
  irrigationPageStyles,
  irrigationPlannerStyles,
} from "@/lib/tailwind";

const IrrigationCanvas = dynamic(() => import("./IrrigationCanvas"), {
  ssr: false,
});

/** The base image that belongs to one plan state, so undo and redo can restore it across crops. */
interface ImageSnapshot {
  imageUrl: string | null;
  imageFile: File | null;
  savedImageUrl: string | null;
  objectUrl: string | null;
}

interface LocationSuggestion {
  displayName: string;
  latitude: number;
  longitude: number;
}

/** Builds a plain, blank yard image as an SVG data URL. */
const createBlankYardImageUrl = (widthPx: number, heightPx: number) =>
  `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${widthPx} ${heightPx}"><rect width="100%" height="100%" fill="#eef3e6"/></svg>`
  )}`;

/** Returns a base-image URL that stays valid across sessions, or null for local-only images. */
function toStorableImageUrl(url: string | null): string | null {
  if (!url) return null;
  if (/^\/(?!\/)/.test(url)) return url;
  if (!/^https?:\/\//i.test(url)) return null;
  const parsed = new URL(url);
  if (parsed.origin === window.location.origin) {
    return `${parsed.pathname}${parsed.search}`;
  }
  return parsed.protocol === "https:" ? url : null;
}

/** Creates a unique identifier for a planner entity. */
const createId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;

/** Converts a plan position in metres to image pixel coordinates. */
function pointToImagePixel(
  point: Position,
  bounds: { width: number; height: number },
  widthPx: number,
  heightPx: number
): ImagePointPx {
  return {
    xPx: (point.x / bounds.width) * widthPx,
    yPx: (point.y / bounds.height) * heightPx,
  };
}

/** Generates the next sequential label for an equipment type. */
function addCount(label: string, nodes: PipeNode[]) {
  return `${label} ${nodes.filter(node => node.label.startsWith(label)).length + 1}`;
}

/** Renders and coordinates the interactive irrigation planning workflow. */
export default function IrrigationPlanner({ buildId }: { buildId?: string }) {
  const [state, dispatch] = useReducer(plannerReducer, undefined, () =>
    createPlannerState(createEmptyPlan())
  );
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [savedImageUrl, setSavedImageUrl] = useState<string | null>(null);
  const [isSavingImage, setIsSavingImage] = useState(false);
  const [imageSaveError, setImageSaveError] = useState("");
  const [imageError, setImageError] = useState("");
  const [locationQuery, setLocationQuery] = useState("");
  const [locationSuggestions, setLocationSuggestions] = useState<
    LocationSuggestion[]
  >([]);
  const [selectedLocation, setSelectedLocation] =
    useState<LocationSuggestion | null>(null);
  const [areSuggestionsLoading, setAreSuggestionsLoading] = useState(false);
  const [suggestionsFailed, setSuggestionsFailed] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [showLocationSuggestions, setShowLocationSuggestions] = useState(false);
  const [isFindingLocation, setIsFindingLocation] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [yardWidthFeet, setYardWidthFeet] = useState("50");
  const [yardLengthFeet, setYardLengthFeet] = useState("40");
  const [dimensionError, setDimensionError] = useState("");
  const [dimensionsTouched, setDimensionsTouched] = useState(false);
  const [isRestarting, setIsRestarting] = useState(false);
  const [restartConfirmOpen, setRestartConfirmOpen] = useState(false);
  const [restartCooldown, setRestartCooldown] = useState(false);
  const [isBuildStarted, setIsBuildStarted] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [calibrationPoints, setCalibrationPoints] = useState<Position[]>([]);
  const [knownDistance, setKnownDistance] = useState("5");
  const [calibrationError, setCalibrationError] = useState("");
  const [buildError, setBuildError] = useState("");
  const [cropError, setCropError] = useState("");
  const [deleteBuildConfirmOpen, setDeleteBuildConfirmOpen] = useState(false);
  const [deleteBuildCooldown, setDeleteBuildCooldown] = useState(false);
  const [isDeletingBuild, setIsDeletingBuild] = useState(false);
  const [deleteBuildError, setDeleteBuildError] = useState("");
  const [isSavingBuild, setIsSavingBuild] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [isLoadingBuild, setIsLoadingBuild] = useState(Boolean(buildId));
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const deleteBuildTimeoutRef = useRef<number | null>(null);
  const isDeletingBuildRef = useRef(false);
  const buildIdRef = useRef<string | null>(null);
  const loadedBuildIdRef = useRef<string | null>(null);
  const lastSavedRef = useRef<{ plan: unknown; image: string | null } | null>(
    null
  );
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const objectUrlRef = useRef<string | null>(null);
  const imageSnapshotsRef = useRef(
    new WeakMap<IrrigationPlan, ImageSnapshot>()
  );
  const retainedObjectUrlsRef = useRef(new Set<string>());
  const restartLockRef = useRef(false);
  const restartTimeoutRef = useRef<number | null>(null);
  const suggestionIndexRef = useRef(0);
  const locationRequestRef = useRef(0);
  const plan = state.present;
  const bounds = useMemo(() => getPlanBounds(plan), [plan]);
  const selectedNode =
    state.selection?.kind === "node"
      ? plan.nodes.find(node => node.id === state.selection?.id)
      : undefined;
  const selectedEdge =
    state.selection?.kind === "edge"
      ? plan.edges.find(edge => edge.id === state.selection?.id)
      : undefined;

  useEffect(() => {
    if (!buildId || loadedBuildIdRef.current === buildId || isAuthLoading) {
      return;
    }
    if (!isAuthenticated) {
      setBuildError("Sign in to open your saved irrigation builds.");
      setIsLoadingBuild(false);
      return;
    }

    loadedBuildIdRef.current = buildId;
    (async () => {
      try {
        const response = await fetch(
          `/api/irrigation/builds/${encodeURIComponent(buildId)}`
        );
        const result = (await response.json()) as {
          build?: { id: string; plan: IrrigationPlan; imageUrl: string | null };
          error?: string;
        };
        if (!response.ok || !result.build) {
          throw new Error(result.error ?? "Unable to open this build.");
        }

        const { plan: loadedPlan, imageUrl: loadedImageUrl } = result.build;
        const yardImage = loadedPlan.yardImage;
        if (!yardImage) throw new Error("This build has no garden image.");

        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = null;
        }
        buildIdRef.current = result.build.id;
        lastSavedRef.current = {
          plan: loadedPlan,
          image: toStorableImageUrl(loadedImageUrl),
        };
        setImageUrl(
          loadedImageUrl ??
            createBlankYardImageUrl(
              yardImage.naturalWidthPx,
              yardImage.naturalHeightPx
            )
        );
        setImageFile(null);
        setSavedImageUrl(null);
        setBuildError("");
        dispatch({ type: "load-plan", plan: loadedPlan });
        setIsBuildStarted(true);
      } catch (error) {
        loadedBuildIdRef.current = null;
        setBuildError(
          error instanceof Error ? error.message : "Unable to open this build."
        );
      } finally {
        setIsLoadingBuild(false);
      }
    })();
  }, [buildId, isAuthenticated, isAuthLoading]);

  useEffect(() => {
    const retained = retainedObjectUrlsRef.current;
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      retained.forEach(url => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    return () => {
      if (restartTimeoutRef.current) {
        window.clearTimeout(restartTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!restartConfirmOpen) return;
    const timeoutId = window.setTimeout(
      () => setRestartConfirmOpen(false),
      15000
    );
    return () => window.clearTimeout(timeoutId);
  }, [restartConfirmOpen]);

  useEffect(() => {
    const query = locationQuery.trim();
    if (query.length < 3 || selectedLocation?.displayName === query) {
      setLocationSuggestions([]);
      setSuggestionsFailed(false);
      setAreSuggestionsLoading(false);
      return;
    }

    const requestId = ++locationRequestRef.current;
    const timeoutId = window.setTimeout(async () => {
      setAreSuggestionsLoading(true);
      try {
        const response = await fetch(
          `/api/irrigation/location?query=${encodeURIComponent(query)}`
        );
        const result = (await response.json()) as {
          suggestions?: LocationSuggestion[];
        };
        if (requestId === locationRequestRef.current) {
          setLocationSuggestions(response.ok ? (result.suggestions ?? []) : []);
          setSuggestionsFailed(!response.ok);
          setActiveSuggestionIndex(-1);
          setShowLocationSuggestions(true);
        }
      } catch {
        if (requestId === locationRequestRef.current) {
          setLocationSuggestions([]);
          setSuggestionsFailed(true);
        }
      } finally {
        if (requestId === locationRequestRef.current)
          setAreSuggestionsLoading(false);
      }
    }, 350);

    return () => window.clearTimeout(timeoutId);
  }, [locationQuery, selectedLocation]);

  /** Validates a selected image and initializes a fresh calibration workflow. */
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
      setImageError(
        "The selected image could not be read. Try a PNG, JPG, or WebP image."
      );
    };
    preview.src = nextUrl;
  };

  /** Changes the planner interaction mode. */
  const setMode = (mode: PlannerMode) => dispatch({ type: "set-mode", mode });

  /** Uploads a yard image and returns its persistent URL. */
  const uploadYardImage = async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    const response = await fetch("/api/irrigation/image", {
      method: "POST",
      body: formData,
    });
    const result = (await response.json()) as {
      url?: string;
      error?: string;
    };
    if (!response.ok || !result.url) {
      throw new Error(result.error || "Unable to save the yard image.");
    }
    return result.url;
  };

  /** Uploads the selected yard image for authenticated persistence. */
  const saveImageToCloudinary = async () => {
    if (!isAuthenticated || !imageFile || isSavingImage) return;

    setIsSavingImage(true);
    setImageSaveError("");
    try {
      setSavedImageUrl(await uploadYardImage(imageFile));
    } catch (error) {
      setImageSaveError(
        error instanceof Error
          ? error.message
          : "Unable to save the yard image."
      );
    } finally {
      setIsSavingImage(false);
    }
  };

  /** Looks up a location and prepares its satellite image as an automatically calibrated plan. */
  const findLocation = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!selectedLocation || isFindingLocation) return false;

    setIsFindingLocation(true);
    setLocationError("");
    try {
      const params = new URLSearchParams({
        lat: String(selectedLocation.latitude),
        lon: String(selectedLocation.longitude),
        name: selectedLocation.displayName,
      });
      const response = await fetch(`/api/irrigation/location?${params}`);
      const result = (await response.json()) as {
        error?: string;
        displayName?: string;
        imageUrl?: string;
        naturalWidthPx?: number;
        naturalHeightPx?: number;
        metersPerPixel?: number;
      };
      if (
        !response.ok ||
        !result.imageUrl ||
        !result.naturalWidthPx ||
        !result.naturalHeightPx ||
        !result.metersPerPixel
      ) {
        throw new Error(result.error ?? "Unable to find that location.");
      }

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      const calibration = {
        firstPointPx: { xPx: 0, yPx: result.naturalHeightPx / 2 },
        secondPointPx: {
          xPx: result.naturalWidthPx - 1,
          yPx: result.naturalHeightPx / 2,
        },
        knownDistance: result.metersPerPixel * (result.naturalWidthPx - 1),
        metersPerPixel: result.metersPerPixel,
      };
      setImageUrl(result.imageUrl);
      setImageFile(null);
      setSavedImageUrl(null);
      setImageError("");
      setCalibrationPoints([]);
      dispatch({
        type: "set-yard-image",
        image: {
          fileName: result.displayName ?? locationQuery.trim(),
          naturalWidthPx: result.naturalWidthPx,
          naturalHeightPx: result.naturalHeightPx,
          calibration,
        },
      });
      dispatch({ type: "set-mode", mode: "idle" });
      return true;
    } catch (error) {
      setLocationError(
        error instanceof Error ? error.message : "Unable to find that location."
      );
      return false;
    } finally {
      setIsFindingLocation(false);
    }
  };

  /** Stores a chosen suggestion; only a chosen suggestion can start the build. */
  const selectSuggestion = (suggestion: LocationSuggestion) => {
    setLocationQuery(suggestion.displayName);
    setSelectedLocation(suggestion);
    setLocationSuggestions([]);
    setActiveSuggestionIndex(-1);
    setShowLocationSuggestions(false);
    setLocationError("");
  };

  /** Handles arrow, Enter and Escape keys for the address suggestion list. */
  const handleLocationKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const isOpen = showLocationSuggestions && locationSuggestions.length > 0;
    if (!isOpen) return;

    const lastIndex = locationSuggestions.length - 1;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveSuggestionIndex(index => (index >= lastIndex ? 0 : index + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveSuggestionIndex(index => (index <= 0 ? lastIndex : index - 1));
    } else if (event.key === "Enter" && activeSuggestionIndex >= 0) {
      event.preventDefault();
      selectSuggestion(locationSuggestions[activeSuggestionIndex]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setShowLocationSuggestions(false);
    }
  };

  /** Creates a calibrated blank plan using user-supplied yard dimensions in feet. */
  const createPlanFromDimensions = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const widthFeet = Number(yardWidthFeet);
    const lengthFeet = Number(yardLengthFeet);
    if (
      !Number.isFinite(widthFeet) ||
      !Number.isFinite(lengthFeet) ||
      widthFeet <= 0 ||
      lengthFeet <= 0
    ) {
      setDimensionError("Width and length must be positive numbers.");
      return false;
    }

    const width = feetToMetres(widthFeet);
    const length = feetToMetres(lengthFeet);
    const naturalWidthPx = 1000;
    const naturalHeightPx = Math.max(
      1,
      Math.round(naturalWidthPx * (length / width))
    );
    const metersPerPixel = width / naturalWidthPx;
    const blankImage = createBlankYardImageUrl(naturalWidthPx, naturalHeightPx);
    const calibration = {
      firstPointPx: { xPx: 0, yPx: 0 },
      secondPointPx: { xPx: naturalWidthPx, yPx: 0 },
      knownDistance: width,
      metersPerPixel,
    };

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setDimensionError("");
    setImageUrl(blankImage);
    setImageFile(null);
    setSavedImageUrl(null);
    setCalibrationPoints([]);
    setCalibrationError("");
    dispatch({
      type: "set-yard-image",
      image: {
        fileName: `${widthFeet} × ${lengthFeet} foot garden`,
        naturalWidthPx,
        naturalHeightPx,
        calibration,
      },
    });
    dispatch({ type: "set-mode", mode: "idle" });
    return true;
  };

  /** Replaces the current equipment with one of two basic suggested layouts. */
  const suggestLayout = () => {
    if (!plan.yardImage) return;
    const suggestion = suggestionIndexRef.current % 2;
    suggestionIndexRef.current += 1;
    const sourceId = createId("source");
    const jointId = createId("joint");
    const source: PipeNode = {
      id: sourceId,
      kind: "source",
      label: "Water source",
      position: snapPoint(
        { x: bounds.width * 0.12, y: bounds.height * 0.5 },
        plan.grid,
        bounds
      ),
    };
    const joint: PipeNode = {
      id: jointId,
      kind: "joint",
      label: "Joint 1",
      position: snapPoint(
        { x: bounds.width * 0.42, y: bounds.height * 0.5 },
        plan.grid,
        bounds
      ),
    };
    const headPositions =
      suggestion === 0
        ? [
            { x: bounds.width * 0.72, y: bounds.height * 0.2 },
            { x: bounds.width * 0.78, y: bounds.height * 0.5 },
            { x: bounds.width * 0.72, y: bounds.height * 0.8 },
          ]
        : [
            { x: bounds.width * 0.46, y: bounds.height * 0.2 },
            { x: bounds.width * 0.78, y: bounds.height * 0.2 },
            { x: bounds.width * 0.46, y: bounds.height * 0.8 },
            { x: bounds.width * 0.78, y: bounds.height * 0.8 },
          ];
    const heads: PipeNode[] = headPositions.map((position, index) => ({
      id: createId("head"),
      kind: "head",
      label: `Sprinkler ${index + 1}`,
      demandLpm: 8,
      position: snapPoint(position, plan.grid, bounds),
    }));
    const edges: PipeEdge[] = [
      {
        id: createId("pipe"),
        from: sourceId,
        to: jointId,
        diameter: 25,
        material: "PVC",
      },
      ...heads.map(head => ({
        id: createId("pipe"),
        from: jointId,
        to: head.id,
        diameter: 20,
        material: "PVC",
      })),
    ];

    dispatch({
      type: "replace-plan",
      plan: { ...plan, nodes: [source, joint, ...heads], edges },
    });
  };

  /** Handles a background click according to the active placement or calibration mode. */
  const placeAt = (point: Position) => {
    if (state.mode === "calibrating") {
      setCalibrationPoints(points => [...points.slice(-1), point]);
      setCalibrationError("");
      return;
    }
    if (state.mode === "placing-source") {
      if (plan.nodes.some(node => node.kind === "source")) return;
      dispatch({
        type: "add-node",
        node: {
          id: createId("source"),
          kind: "source",
          label: "Water source",
          position: snapPoint(point, plan.grid, bounds),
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
          position: snapPoint(point, plan.grid, bounds),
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
          position: snapPoint(point, plan.grid, bounds),
        },
      });
    }
  };

  /** Converts the selected points and known distance into image calibration metadata. */
  const completeCalibration = () => {
    const yardImage = plan.yardImage;
    if (!yardImage || calibrationPoints.length !== 2) {
      setCalibrationError(
        "Choose exactly two calibration points on the image."
      );
      return;
    }
    try {
      const first = pointToImagePixel(
        calibrationPoints[0],
        plan.fallbackBounds,
        yardImage.naturalWidthPx,
        yardImage.naturalHeightPx
      );
      const second = pointToImagePixel(
        calibrationPoints[1],
        plan.fallbackBounds,
        yardImage.naturalWidthPx,
        yardImage.naturalHeightPx
      );
      const calibration = createImageCalibration(
        first,
        second,
        Number(knownDistance)
      );
      dispatch({
        type: "set-yard-image",
        image: { ...yardImage, calibration },
      });
      dispatch({ type: "set-mode", mode: "idle" });
      setCalibrationPoints([]);
      setCalibrationError("");
    } catch (error) {
      setCalibrationError(
        error instanceof Error ? error.message : "Calibration failed."
      );
    }
  };

  /** Connects the pending equipment node to the chosen destination node. */
  const connectTo = (nodeId: string) => {
    if (!state.connectingFrom || state.connectingFrom === nodeId) return;
    const edge: PipeEdge = {
      id: createId("pipe"),
      from: state.connectingFrom,
      to: nodeId,
      diameter: 20,
      material: "PVC",
    };
    const exists = plan.edges.some(
      candidate =>
        (candidate.from === edge.from && candidate.to === edge.to) ||
        (candidate.from === edge.to && candidate.to === edge.from)
    );
    if (exists) {
      dispatch({ type: "cancel" });
      return;
    }
    dispatch({ type: "add-edge", edge });
  };

  /** Removes the currently selected node or pipe from the plan. */
  const deleteSelection = () => {
    if (!state.selection) return;
    if (state.selection.kind === "node") {
      dispatch({ type: "delete-node", nodeId: state.selection.id });
    } else {
      dispatch({ type: "delete-edge", edgeId: state.selection.id });
    }
  };

  /** Clears all planner state back to the garden-details entry screen. */
  const resetBuildState = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setImageUrl(null);
    setImageFile(null);
    setSavedImageUrl(null);
    setImageSaveError("");
    setImageError("");
    setLocationQuery("");
    setLocationError("");
    setYardWidthFeet("50");
    setYardLengthFeet("40");
    setDimensionError("");
    setShowTutorial(false);
    setCalibrationPoints([]);
    setKnownDistance("5");
    setCalibrationError("");
    setIsBuildStarted(false);
    setRestartConfirmOpen(false);
    setBuildError("");
    buildIdRef.current = null;
    lastSavedRef.current = null;
    if (buildId) window.history.replaceState(null, "", "/tools/irrigation");
    suggestionIndexRef.current = 0;
    dispatch({ type: "replace-plan", plan: createEmptyPlan() });
  };

  /** Clears the pipes and equipment but keeps the garden image and its calibration, after a guarded confirmation. */
  const restartBuild = () => {
    if (restartLockRef.current || isRestarting || restartCooldown) return;

    if (!restartConfirmOpen) {
      setRestartConfirmOpen(true);
      setRestartCooldown(true);
      restartTimeoutRef.current = window.setTimeout(() => {
        setRestartCooldown(false);
      }, 1500);
      return;
    }

    restartLockRef.current = true;
    setIsRestarting(true);
    setRestartConfirmOpen(false);
    setShowTutorial(false);
    setBuildError("");
    dispatch({
      type: "replace-plan",
      plan: { ...plan, nodes: [], edges: [] },
    });

    window.setTimeout(() => {
      restartLockRef.current = false;
      setIsRestarting(false);
    }, 500);
  };

  /** Permanently deletes the saved build after a second, confirming click. */
  const deleteBuild = async () => {
    if (isDeletingBuild || deleteBuildCooldown) return;

    if (!deleteBuildConfirmOpen) {
      setDeleteBuildConfirmOpen(true);
      setDeleteBuildError("");
      setDeleteBuildCooldown(true);
      deleteBuildTimeoutRef.current = window.setTimeout(() => {
        setDeleteBuildCooldown(false);
      }, 5000);
      return;
    }

    isDeletingBuildRef.current = true;
    setIsDeletingBuild(true);
    setDeleteBuildError("");
    try {
      await saveChainRef.current;
      const id = buildIdRef.current;
      if (id) {
        const response = await fetch(
          `/api/irrigation/builds/${encodeURIComponent(id)}`,
          { method: "DELETE" }
        );
        if (!response.ok && response.status !== 404) {
          const result = (await response.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(result.error ?? "Unable to delete this build.");
        }
      }
      setDeleteBuildConfirmOpen(false);
      resetBuildState();
    } catch (error) {
      setDeleteBuildError(
        error instanceof Error ? error.message : "Unable to delete this build."
      );
    } finally {
      isDeletingBuildRef.current = false;
      setIsDeletingBuild(false);
    }
  };

  /** Starts the build with the uploaded image, a validated address, or manual dimensions. */
  const startBuild = async () => {
    if (isStarting || isBuildStarted) return;
    setIsStarting(true);
    try {
      let ready = imageFile !== null && plan.yardImage !== null;
      if (!ready && selectedLocation) {
        ready = await findLocation();
      } else if (
        !ready &&
        dimensionsTouched &&
        yardWidthFeet &&
        yardLengthFeet
      ) {
        ready = createPlanFromDimensions();
      }
      if (ready) {
        const gardenWidth = Number(yardWidthFeet);
        const gardenLength = Number(yardLengthFeet);
        if (
          dimensionsTouched &&
          Number.isFinite(gardenWidth) &&
          Number.isFinite(gardenLength) &&
          gardenWidth > 0 &&
          gardenLength > 0
        ) {
          dispatch({
            type: "set-garden-size",
            width: gardenWidth,
            length: gardenLength,
          });
        }
        setIsBuildStarted(true);
        setShowTutorial(false);
      }
    } finally {
      setIsStarting(false);
    }
  };

  /** Crops the yard image to a region (metres), keeping the scale and moving equipment with it. */
  const cropImage = async (
    region: { x: number; y: number; width: number; height: number },
    rotationDegrees: number
  ): Promise<boolean> => {
    const yardImage = plan.yardImage;
    const calibration = yardImage?.calibration;
    if (!yardImage || !calibration || !imageUrl) return false;

    setCropError("");
    const metresPerPixel = calibration.metersPerPixel;
    const sourceWidth = yardImage.naturalWidthPx;
    const sourceHeight = yardImage.naturalHeightPx;
    const x = clamp(Math.round(region.x / metresPerPixel), 0, sourceWidth - 1);
    const y = clamp(Math.round(region.y / metresPerPixel), 0, sourceHeight - 1);
    const width = clamp(
      Math.round(region.width / metresPerPixel),
      1,
      sourceWidth - x
    );
    const height = clamp(
      Math.round(region.height / metresPerPixel),
      1,
      sourceHeight - y
    );

    try {
      let nextImageUrl: string;
      let nextImageFile: File | null = imageFile;
      let nextObjectUrl: string | null = null;
      const nextSavedImageUrl: string | null = null;
      if (imageUrl.startsWith("data:image/svg+xml")) {
        nextImageUrl = createBlankYardImageUrl(width, height);
      } else {
        const mimeType =
          imageFile?.type === "image/png" ? "image/png" : "image/jpeg";
        const blob = await cropImageToBlob({
          url: imageUrl,
          widthPx: sourceWidth,
          heightPx: sourceHeight,
          region: { x, y, width, height },
          rotationDegrees,
          mimeType,
        });
        nextImageFile = new File(
          [blob],
          `cropped-garden.${mimeType === "image/png" ? "png" : "jpg"}`,
          { type: mimeType }
        );
        const validationError = validateImageUpload(nextImageFile);
        if (validationError) throw new Error(validationError);
        nextObjectUrl = URL.createObjectURL(nextImageFile);
        nextImageUrl = nextObjectUrl;
      }

      const originX = x * metresPerPixel;
      const originY = y * metresPerPixel;
      const newWidth = width * metresPerPixel;
      const newHeight = height * metresPerPixel;
      const tolerance = metresPerPixel;
      const nodes = plan.nodes
        .map(node => ({
          ...node,
          position: {
            x: node.position.x - originX,
            y: node.position.y - originY,
          },
        }))
        .filter(
          node =>
            node.position.x >= -tolerance &&
            node.position.x <= newWidth + tolerance &&
            node.position.y >= -tolerance &&
            node.position.y <= newHeight + tolerance
        )
        .map(node => ({
          ...node,
          position: {
            x: clamp(node.position.x, 0, newWidth),
            y: clamp(node.position.y, 0, newHeight),
          },
        }));
      const nodeIds = new Set(nodes.map(node => node.id));
      const shiftPoint = (point: ImagePointPx): ImagePointPx => ({
        xPx: point.xPx - x,
        yPx: point.yPx - y,
      });

      // Earlier crops stay on the undo stack, so their blob URLs are kept until unmount.
      imageSnapshotsRef.current.set(plan, {
        imageUrl,
        imageFile,
        savedImageUrl,
        objectUrl: objectUrlRef.current,
      });
      const nextPlan: IrrigationPlan = {
        ...plan,
        fallbackBounds: { width: newWidth, height: newHeight },
        nodes,
        edges: plan.edges.filter(
          edge => nodeIds.has(edge.from) && nodeIds.has(edge.to)
        ),
        yardImage: {
          ...yardImage,
          // Cleared so the garden size is derived from the cropped image.
          gardenSizeFeet: undefined,
          naturalWidthPx: width,
          naturalHeightPx: height,
          calibration: {
            ...calibration,
            firstPointPx: shiftPoint(calibration.firstPointPx),
            secondPointPx: shiftPoint(calibration.secondPointPx),
          },
        },
      };
      imageSnapshotsRef.current.set(nextPlan, {
        imageUrl: nextImageUrl,
        imageFile: nextImageFile,
        savedImageUrl: nextSavedImageUrl,
        objectUrl: nextObjectUrl,
      });
      if (nextObjectUrl) retainedObjectUrlsRef.current.add(nextObjectUrl);
      objectUrlRef.current = nextObjectUrl;
      setImageUrl(nextImageUrl);
      setImageFile(nextImageFile);
      setSavedImageUrl(nextSavedImageUrl);
      setImageSaveError("");
      setBuildError("");
      dispatch({ type: "replace-plan", plan: nextPlan });
      return true;
    } catch (error) {
      setCropError(
        error instanceof Error ? error.message : "Unable to crop the image."
      );
      return false;
    }
  };

  /** Undoes or redoes a plan change, restoring the base image when it crosses a crop. */
  const stepHistory = (direction: "undo" | "redo") => {
    const target = direction === "undo" ? state.past.at(-1) : state.future[0];
    const snapshot = target && imageSnapshotsRef.current.get(target);
    if (snapshot) {
      objectUrlRef.current = snapshot.objectUrl;
      setImageUrl(snapshot.imageUrl);
      setImageFile(snapshot.imageFile);
      setSavedImageUrl(snapshot.savedImageUrl);
    }
    dispatch({ type: direction });
  };

  const hasBaseImage = Boolean(imageUrl && plan.yardImage);
  const isReadyToPlan = Boolean(hasBaseImage && plan.yardImage?.calibration);
  const persistedImageUrl = toStorableImageUrl(savedImageUrl ?? imageUrl);

  /** Queues a save of the build (create or update) and resolves true on success. */
  const saveBuild = (planToSave: IrrigationPlan, image: string | null) => {
    lastSavedRef.current = { plan: planToSave, image };
    const body = JSON.stringify({ plan: planToSave, imageUrl: image });
    const result = saveChainRef.current.then(async () => {
      if (isDeletingBuildRef.current) return false;
      try {
        const id = buildIdRef.current;
        const response = await fetch(
          id
            ? `/api/irrigation/builds/${encodeURIComponent(id)}`
            : "/api/irrigation/builds",
          {
            method: id ? "PUT" : "POST",
            headers: { "Content-Type": "application/json" },
            body,
          }
        );
        const saved = (await response.json()) as {
          id?: string;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(saved.error ?? "Unable to save your build.");
        }
        if (!id && saved.id) buildIdRef.current = saved.id;
        setBuildError("");
        return true;
      } catch (error) {
        lastSavedRef.current = null;
        setBuildError(
          error instanceof Error ? error.message : "Unable to save your build."
        );
        return false;
      }
    });
    saveChainRef.current = result.then(() => undefined);
    return result;
  };

  /** Saves the current build on demand instead of waiting for the autosave. */
  const saveBuildNow = async () => {
    if (isSavingBuild || !isReadyToPlan) return;
    setIsSavingBuild(true);
    setJustSaved(false);
    const ok = await saveBuild(plan, persistedImageUrl);
    setIsSavingBuild(false);
    if (ok) setJustSaved(true);
  };

  useEffect(() => {
    if (!justSaved) return;
    const timeoutId = window.setTimeout(() => setJustSaved(false), 2500);
    return () => window.clearTimeout(timeoutId);
  }, [justSaved]);

  // Autosaves the build for signed-in users once it has a calibrated garden;
  // the first save happens immediately so the build exists right after Start.
  useEffect(() => {
    if (
      !isAuthenticated ||
      !isBuildStarted ||
      !isReadyToPlan ||
      (lastSavedRef.current?.plan === plan &&
        lastSavedRef.current.image === persistedImageUrl)
    ) {
      return;
    }

    const timeoutId = window.setTimeout(
      () => {
        if (isDeletingBuildRef.current) return;
        if (
          lastSavedRef.current?.plan === plan &&
          lastSavedRef.current.image === persistedImageUrl
        ) {
          return;
        }
        void saveBuild(plan, persistedImageUrl);
      },
      buildIdRef.current ? 1500 : 0
    );

    return () => window.clearTimeout(timeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, persistedImageUrl, isAuthenticated, isBuildStarted, isReadyToPlan]);

  useEffect(() => {
    if (!deleteBuildConfirmOpen) return;
    const timeoutId = window.setTimeout(
      () => setDeleteBuildConfirmOpen(false),
      15000
    );
    return () => window.clearTimeout(timeoutId);
  }, [deleteBuildConfirmOpen]);

  useEffect(() => {
    return () => {
      if (deleteBuildTimeoutRef.current) {
        window.clearTimeout(deleteBuildTimeoutRef.current);
      }
    };
  }, []);

  const canStart = Boolean(
    !isStarting &&
    (imageFile ||
      selectedLocation ||
      (dimensionsTouched && yardWidthFeet && yardLengthFeet))
  );

  if (isAuthLoading || isLoadingBuild) {
    return (
      <div className={irrigationPlannerStyles.loading}>
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className={irrigationPlannerStyles.shell}>
      {buildError && (
        <p className={irrigationPlannerStyles.error} role="alert">
          {buildError}
        </p>
      )}
      <section className={irrigationPlannerStyles.setupCard}>
        {!hasBaseImage && (
          <>
            <div className={irrigationPlannerStyles.setupGrid}>
              <div>
                <form
                  className={irrigationPlannerStyles.locationForm}
                  onSubmit={event => {
                    event.preventDefault();
                    void startBuild();
                  }}
                >
                  <label
                    className={irrigationPlannerStyles.locationLabel}
                    htmlFor="irrigation-location"
                  >
                    Enter your garden location
                  </label>
                  <div className={irrigationPlannerStyles.locationControls}>
                    <div className={irrigationPlannerStyles.searchField}>
                      <input
                        id="irrigation-location"
                        className={irrigationPlannerStyles.searchInput}
                        type="search"
                        placeholder="Start typing your address"
                        value={locationQuery}
                        onChange={event => {
                          setLocationQuery(event.target.value);
                          setSelectedLocation(null);
                          setLocationError("");
                          setShowLocationSuggestions(true);
                        }}
                        autoComplete="off"
                        role="combobox"
                        aria-autocomplete="list"
                        aria-expanded={
                          showLocationSuggestions &&
                          locationSuggestions.length > 0
                        }
                        aria-controls="irrigation-location-suggestions"
                        aria-activedescendant={
                          activeSuggestionIndex >= 0
                            ? `irrigation-location-option-${activeSuggestionIndex}`
                            : undefined
                        }
                        onKeyDown={handleLocationKeyDown}
                        onFocus={() => setShowLocationSuggestions(true)}
                        onBlur={() => {
                          setShowLocationSuggestions(false);
                          if (locationQuery.trim() && !selectedLocation) {
                            setLocationError(
                              "Choose an address from the suggestions."
                            );
                          }
                        }}
                      />
                      {locationQuery && (
                        <button
                          type="button"
                          className={irrigationPlannerStyles.searchClear}
                          aria-label="Clear garden location"
                          onClick={() => {
                            setLocationQuery("");
                            setLocationError("");
                            setSelectedLocation(null);
                            setLocationSuggestions([]);
                            setShowLocationSuggestions(false);
                          }}
                        >
                          <X aria-hidden="true" size={20} strokeWidth={2.5} />
                        </button>
                      )}
                      {showLocationSuggestions &&
                        locationQuery.trim().length >= 3 && (
                          <div
                            id="irrigation-location-suggestions"
                            className={irrigationPlannerStyles.suggestions}
                          >
                            <p
                              className={
                                irrigationPlannerStyles.suggestionStatus
                              }
                              role="status"
                            >
                              {areSuggestionsLoading && "Searching…"}
                              {!areSuggestionsLoading &&
                                suggestionsFailed &&
                                "Address search is unavailable. Please try again."}
                              {!areSuggestionsLoading &&
                                !suggestionsFailed &&
                                locationSuggestions.length === 0 &&
                                "No matching addresses found."}
                            </p>
                            <div
                              role="listbox"
                              aria-label="Address suggestions"
                            >
                              {locationSuggestions.map((suggestion, index) => (
                                <button
                                  key={`${suggestion.latitude}-${suggestion.longitude}-${suggestion.displayName}`}
                                  id={`irrigation-location-option-${index}`}
                                  type="button"
                                  tabIndex={-1}
                                  className={cn(
                                    irrigationPlannerStyles.suggestion,
                                    index === activeSuggestionIndex &&
                                      irrigationPlannerStyles.suggestionActive
                                  )}
                                  role="option"
                                  aria-selected={
                                    index === activeSuggestionIndex
                                  }
                                  onMouseDown={event => event.preventDefault()}
                                  onClick={() => selectSuggestion(suggestion)}
                                >
                                  {suggestion.displayName}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                    </div>
                  </div>
                </form>
                <p className={irrigationPlannerStyles.muted}>
                  Address search by{" "}
                  <a
                    href="https://www.geoapify.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    Geoapify
                  </a>
                  , © OpenStreetMap contributors.
                </p>
                {locationError && (
                  <div className={irrigationPlannerStyles.locationMessage}>
                    <p className={irrigationPlannerStyles.error} role="alert">
                      {locationError}
                    </p>
                  </div>
                )}
              </div>
              <div
                className={irrigationPlannerStyles.setupDivider}
                aria-hidden="true"
              >
                or
              </div>
              <div className={irrigationPlannerStyles.uploadColumn}>
                <label className={irrigationPlannerStyles.uploadLabel}>
                  <span className={irrigationPlannerStyles.uploadLabelText}>
                    Upload an overhead image instead
                  </span>
                  <input
                    className={irrigationPlannerStyles.uploadInput}
                    type="file"
                    accept="image/*"
                    onChange={event => selectFile(event.target.files?.[0])}
                  />
                </label>
                <p className={irrigationPlannerStyles.muted}>
                  Uploaded images stay in this browser session unless build is
                  saved to profile.
                </p>
              </div>
            </div>
            {imageFile && !isAuthLoading && isAuthenticated && (
              <div className={irrigationPlannerStyles.uploadActions}>
                <button
                  type="button"
                  className={buttonStyles.secondary}
                  disabled={isSavingImage}
                  onClick={saveImageToCloudinary}
                >
                  {isSavingImage ? "Saving image…" : "Save image to Cloudinary"}
                </button>
                {savedImageUrl && (
                  <span
                    className={irrigationPlannerStyles.success}
                    role="status"
                  >
                    Yard image saved.
                  </span>
                )}
              </div>
            )}
            {imageFile && !isAuthLoading && !isAuthenticated && (
              <p className={irrigationPlannerStyles.copy}>
                Sign in to save your yard image to Cloudinary. Local planning
                does not require an account.
              </p>
            )}
            {imageSaveError && (
              <p className={irrigationPlannerStyles.error} role="alert">
                {imageSaveError}
              </p>
            )}
            {imageError && (
              <p className={irrigationPlannerStyles.error} role="alert">
                {imageError}
              </p>
            )}
            <p className={irrigationPlannerStyles.dimensionHeading}>
              Enter your overall garden dimensions
            </p>
            <div className={irrigationPlannerStyles.dimensionFields}>
              <label className={irrigationPlannerStyles.dimensionLabel}>
                <span>Width (ft)</span>
                <input
                  className={irrigationPlannerStyles.dimensionInput}
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={yardWidthFeet}
                  onChange={event => {
                    setYardWidthFeet(event.target.value);
                    setDimensionsTouched(true);
                  }}
                  required
                />
              </label>
              <label className={irrigationPlannerStyles.dimensionLabel}>
                <span>Length (ft)</span>
                <input
                  className={irrigationPlannerStyles.dimensionInput}
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={yardLengthFeet}
                  onChange={event => {
                    setYardLengthFeet(event.target.value);
                    setDimensionsTouched(true);
                  }}
                  required
                />
              </label>
            </div>
            {dimensionError && (
              <p className={irrigationPlannerStyles.error} role="alert">
                {dimensionError}
              </p>
            )}
            <p className={irrigationPageStyles.intro}>
              <AlertTriangle
                className={irrigationPageStyles.introIcon}
                aria-hidden="true"
              />
              Note: Your builds will only be saved if you&apos;ve created a
              profile and have logged in, then builds and changes will be saved
              automatically. You can return to previous builds from your
              Dashboard.
            </p>
            <div className={irrigationPlannerStyles.startAction}>
              <button
                type="button"
                className={buttonStyles.primary}
                disabled={!canStart}
                onClick={() => void startBuild()}
              >
                {isStarting ? "Starting…" : "Start"}
              </button>
            </div>
          </>
        )}

        {hasBaseImage && imageFile && !isAuthLoading && isAuthenticated && (
          <div className={irrigationPlannerStyles.uploadActions}>
            <button
              type="button"
              className={buttonStyles.secondary}
              disabled={isSavingImage}
              onClick={saveImageToCloudinary}
            >
              {isSavingImage ? "Saving image…" : "Save image to Cloudinary"}
            </button>
            {savedImageUrl && (
              <span className={irrigationPlannerStyles.success} role="status">
                Yard image saved.
              </span>
            )}
          </div>
        )}

        {hasBaseImage && imageFile && !isAuthLoading && !isAuthenticated && (
          <p className={irrigationPlannerStyles.copy}>
            Sign in to save your yard image to Cloudinary. Local planning does
            not require an account.
          </p>
        )}

        {hasBaseImage && imageSaveError && (
          <p className={irrigationPlannerStyles.error} role="alert">
            {imageSaveError}
          </p>
        )}

        {isBuildStarted && state.mode === "calibrating" && plan.yardImage && (
          <div className={irrigationPlannerStyles.calibrationCard}>
            <div className={irrigationPlannerStyles.calibrationLayout}>
              <div className={irrigationPlannerStyles.calibrationCopy}>
                <strong>Step 1:</strong> Click the two ends of a known
                measurement on the image.
                <span className={irrigationPlannerStyles.inlineGap}>
                  Points selected: {calibrationPoints.length}/2
                </span>
              </div>
              <label className={irrigationPlannerStyles.calibrationLabel}>
                <span className={irrigationPlannerStyles.inlineFieldLabel}>
                  Known distance (m)
                </span>
                <input
                  className={irrigationPlannerStyles.calibrationNumber}
                  type="number"
                  min="0.01"
                  step="0.1"
                  value={knownDistance}
                  onChange={event => setKnownDistance(event.target.value)}
                />
              </label>
              <button
                type="button"
                className={buttonStyles.primary}
                onClick={completeCalibration}
              >
                Apply scale
              </button>
              <button
                type="button"
                className={buttonStyles.tertiary}
                onClick={() => setCalibrationPoints([])}
              >
                Reset points
              </button>
            </div>
            {calibrationError && (
              <p className={irrigationPlannerStyles.error} role="alert">
                {calibrationError}
              </p>
            )}
          </div>
        )}

        {isBuildStarted && hasBaseImage && (
          <div
            className={irrigationPlannerStyles.actions}
            aria-label="Suggested layouts and help"
          >
            <button
              type="button"
              className={buttonStyles.primary}
              disabled={!hasBaseImage}
              onClick={suggestLayout}
            >
              Autosuggest
            </button>
            <button
              type="button"
              className={buttonStyles.tertiary}
              aria-expanded={showTutorial}
              onClick={() => setShowTutorial(value => !value)}
            >
              Tutorial
            </button>
            <button
              type="button"
              className={buttonStyles.danger}
              disabled={isRestarting || restartCooldown}
              onClick={restartBuild}
            >
              {isRestarting
                ? "Restarting…"
                : restartConfirmOpen
                  ? "Are you sure?"
                  : "Restart Build"}
            </button>
          </div>
        )}

        {isBuildStarted && hasBaseImage && showTutorial && (
          <section className={irrigationPlannerStyles.tutorial}>
            <h2 className={irrigationPlannerStyles.tutorialTitle}>
              Planner tutorial
            </h2>
            <ol className={irrigationPlannerStyles.tutorialList}>
              <li>Find your garden by location or upload an overhead image.</li>
              <li>
                For an uploaded image, mark two points and enter their known
                distance.
              </li>
              <li>
                Add a water source, joints, and sprinkler heads, or start from
                Autosuggest.
              </li>
              <li>
                Select equipment, choose “Connect from selected,” and click the
                next component.
              </li>
              <li>
                Drag components to adjust the layout and use Undo or Redo while
                planning.
              </li>
              <li>
                Have an irrigation professional verify pressure, flow,
                materials, and local installation requirements.
              </li>
            </ol>
          </section>
        )}

        {isBuildStarted && hasBaseImage && (
          <>
            <div className={irrigationPlannerStyles.editorGrid}>
              <IrrigationCanvas
                plan={plan}
                imageUrl={imageUrl}
                mode={state.mode}
                selection={state.selection}
                connectingFrom={state.connectingFrom}
                calibrationPoints={calibrationPoints}
                canUndo={state.past.length > 0}
                canRedo={state.future.length > 0}
                onUndo={() => stepHistory("undo")}
                onRedo={() => stepHistory("redo")}
                onCrop={cropImage}
                cropError={cropError}
                onBackgroundPoint={placeAt}
                onMoveNode={(nodeId, position) =>
                  dispatch({ type: "move-node", nodeId, position })
                }
                onSelectNode={nodeId =>
                  dispatch({
                    type: "select",
                    selection: { kind: "node", id: nodeId },
                  })
                }
                onSelectEdge={edgeId =>
                  dispatch({
                    type: "select",
                    selection: { kind: "edge", id: edgeId },
                  })
                }
                onConnectNode={connectTo}
              />

              <div className={irrigationPlannerStyles.sideColumn}>
                {isReadyToPlan && (
                  <div
                    className={irrigationPlannerStyles.toolPanel}
                    aria-label="Planner actions"
                  >
                    <button
                      type="button"
                      className={buttonStyles.primary}
                      onClick={() => setMode("placing-source")}
                      disabled={plan.nodes.some(node => node.kind === "source")}
                    >
                      Add water source
                    </button>
                    <button
                      type="button"
                      className={buttonStyles.tertiary}
                      onClick={() => setMode("placing-joint")}
                    >
                      Add joint
                    </button>
                    <button
                      type="button"
                      className={buttonStyles.tertiary}
                      onClick={() => setMode("placing-head")}
                    >
                      Add sprinkler
                    </button>
                    <button
                      type="button"
                      className={buttonStyles.tertiary}
                      disabled={!selectedNode}
                      onClick={() =>
                        selectedNode &&
                        dispatch({
                          type: "begin-connection",
                          nodeId: selectedNode.id,
                        })
                      }
                    >
                      Connect from selected
                    </button>
                    <button
                      type="button"
                      className={buttonStyles.danger}
                      disabled={!state.selection}
                      onClick={deleteSelection}
                    >
                      Delete selected
                    </button>
                    <button
                      type="button"
                      className={buttonStyles.secondary}
                      onClick={() => dispatch({ type: "cancel" })}
                    >
                      Cancel mode
                    </button>
                  </div>
                )}

                {(selectedNode || selectedEdge) && (
                  <aside className={irrigationPlannerStyles.editorAside}>
                    <section className={irrigationPlannerStyles.editorCard}>
                      <h2 className={irrigationPlannerStyles.editorTitle}>
                        Selected {selectedNode ? selectedNode.kind : "pipe"}
                      </h2>
                      {selectedNode && (
                        <div className={irrigationPlannerStyles.editorContent}>
                          <label className={irrigationPlannerStyles.fieldLabel}>
                            <span
                              className={irrigationPlannerStyles.fieldLabelText}
                            >
                              Label
                            </span>
                            <input
                              className={irrigationPlannerStyles.input}
                              value={selectedNode.label}
                              onChange={event =>
                                dispatch({
                                  type: "update-node",
                                  node: {
                                    ...selectedNode,
                                    label: event.target.value,
                                  },
                                })
                              }
                            />
                          </label>
                          <p>
                            X {selectedNode.position.x.toFixed(2)} m · Y{" "}
                            {selectedNode.position.y.toFixed(2)} m
                          </p>
                        </div>
                      )}
                      {selectedEdge && (
                        <div className={irrigationPlannerStyles.editorContent}>
                          <label className={irrigationPlannerStyles.fieldLabel}>
                            <span
                              className={irrigationPlannerStyles.fieldLabelText}
                            >
                              Diameter (mm)
                            </span>
                            <input
                              className={irrigationPlannerStyles.input}
                              type="number"
                              min="1"
                              value={selectedEdge.diameter}
                              onChange={event =>
                                dispatch({
                                  type: "update-edge",
                                  edge: {
                                    ...selectedEdge,
                                    diameter: Math.max(
                                      1,
                                      Number(event.target.value)
                                    ),
                                  },
                                })
                              }
                            />
                          </label>
                          <p className={irrigationPlannerStyles.status}>
                            Material: {selectedEdge.material}
                          </p>
                        </div>
                      )}
                    </section>
                  </aside>
                )}
              </div>
            </div>

            {isAuthenticated && (
              <div className="dashboard-settings-column dashboard-settings-column--danger">
                <div className={irrigationPlannerStyles.buildActions}>
                  <button
                    type="button"
                    className={irrigationPlannerStyles.saveBuildButton}
                    onClick={() => void saveBuildNow()}
                    disabled={isSavingBuild || !isReadyToPlan}
                  >
                    {isSavingBuild ? (
                      <span className="dashboard-delete-content">
                        <LoadingSpinner
                          size="sm"
                          className="h-6 leading-none text-white"
                          text=""
                        />
                        <span>Saving...</span>
                      </span>
                    ) : (
                      <span className="dashboard-delete-content">
                        <Save
                          className="dashboard-delete-icon"
                          aria-hidden="true"
                        />
                        <span>{justSaved ? "Saved" : "Save"}</span>
                      </span>
                    )}
                  </button>
                  <div className="flex flex-col items-end gap-1">
                    <button
                      type="button"
                      className="dashboard-delete-button !w-auto !font-normal"
                      onClick={() => void deleteBuild()}
                      disabled={isDeletingBuild || deleteBuildCooldown}
                    >
                      {deleteBuildCooldown ? (
                        <span className="dashboard-delete-content">
                          <LoadingSpinner
                            size="sm"
                            className="h-6 leading-none text-white"
                            text=""
                          />
                          <span>Deleting build...</span>
                        </span>
                      ) : (
                        <span className="dashboard-delete-content">
                          <AlertTriangle
                            className="dashboard-delete-icon"
                            aria-hidden="true"
                          />
                          <span>
                            {deleteBuildConfirmOpen
                              ? "Are you sure? Delete build"
                              : "Delete build"}
                          </span>
                        </span>
                      )}
                    </button>
                    {deleteBuildConfirmOpen && (
                      <p className="dashboard-delete-warning !mt-0 inline-flex items-center gap-2">
                        <AlertTriangle
                          className="dashboard-delete-icon"
                          aria-hidden="true"
                        />
                        This will permanently delete this saved build.
                      </p>
                    )}
                  </div>
                </div>

                {deleteBuildError && (
                  <p className="dashboard-delete-error">{deleteBuildError}</p>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
