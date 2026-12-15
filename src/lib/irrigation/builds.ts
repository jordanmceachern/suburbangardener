import type { IrrigationPlan } from "./types";
import { getPlanBounds, metresToFeet } from "./units";

export const MAX_BUILDS_PER_USER = 50;
const MAX_PLAN_JSON_LENGTH = 500_000;
const MAX_IMAGE_URL_LENGTH = 2000;

export interface BuildPayload {
  plan: IrrigationPlan;
  imageUrl: string | null;
  widthFeet: number;
  lengthFeet: number;
}

/** Formats a build's overall dimensions for display, e.g. "50 × 40 ft". */
export function formatBuildDimensions(widthFeet: number, lengthFeet: number) {
  const format = (value: number) => String(Math.round(value * 10) / 10);
  return `${format(widthFeet)} × ${format(lengthFeet)} ft`;
}

/** Allows only same-site paths and https URLs for a stored base image. */
function isStorableImageUrl(value: string) {
  if (value.length > MAX_IMAGE_URL_LENGTH) return false;
  return /^\/(?!\/)/.test(value) || /^https:\/\//i.test(value);
}

/** Validates an untrusted request body and derives the build's dimensions. */
export function parseBuildPayload(
  body: unknown
): { value: BuildPayload } | { error: string } {
  if (!body || typeof body !== "object") {
    return { error: "A build plan is required." };
  }

  const { plan, imageUrl } = body as { plan?: unknown; imageUrl?: unknown };
  const candidate = plan as Partial<IrrigationPlan> | null | undefined;
  if (
    !candidate ||
    typeof candidate !== "object" ||
    candidate.schemaVersion !== 1 ||
    !Array.isArray(candidate.nodes) ||
    !Array.isArray(candidate.edges) ||
    !candidate.yardImage
  ) {
    return { error: "The build plan is invalid." };
  }
  if (JSON.stringify(candidate).length > MAX_PLAN_JSON_LENGTH) {
    return { error: "The build plan is too large." };
  }

  let widthFeet: number;
  let lengthFeet: number;
  try {
    const garden = candidate.yardImage.gardenSizeFeet;
    if (
      garden &&
      Number.isFinite(garden.width) &&
      Number.isFinite(garden.length) &&
      garden.width > 0 &&
      garden.length > 0
    ) {
      widthFeet = garden.width;
      lengthFeet = garden.length;
    } else {
      const bounds = getPlanBounds(candidate as IrrigationPlan);
      widthFeet = metresToFeet(bounds.width);
      lengthFeet = metresToFeet(bounds.height);
    }
  } catch {
    return { error: "The build plan dimensions are invalid." };
  }
  if (
    !Number.isFinite(widthFeet) ||
    !Number.isFinite(lengthFeet) ||
    widthFeet <= 0 ||
    lengthFeet <= 0
  ) {
    return { error: "The build plan dimensions are invalid." };
  }

  if (imageUrl != null && imageUrl !== "") {
    if (typeof imageUrl !== "string" || !isStorableImageUrl(imageUrl)) {
      return { error: "The build image URL is invalid." };
    }
  }

  return {
    value: {
      plan: candidate as IrrigationPlan,
      imageUrl: typeof imageUrl === "string" && imageUrl ? imageUrl : null,
      widthFeet,
      lengthFeet,
    },
  };
}
