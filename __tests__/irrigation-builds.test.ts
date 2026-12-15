import {
  formatBuildDimensions,
  parseBuildPayload,
} from "@/lib/irrigation/builds";
import { createEmptyPlan } from "@/lib/irrigation/types";
import { feetToMetres } from "@/lib/irrigation/units";

const createPlan = () => {
  const widthM = feetToMetres(50);
  return {
    ...createEmptyPlan(),
    yardImage: {
      fileName: "50 × 40 foot garden",
      naturalWidthPx: 1000,
      naturalHeightPx: 800,
      calibration: {
        firstPointPx: { xPx: 0, yPx: 0 },
        secondPointPx: { xPx: 1000, yPx: 0 },
        knownDistance: widthM,
        metersPerPixel: widthM / 1000,
      },
    },
  };
};

describe("irrigation build helpers", () => {
  it("formats overall dimensions", () => {
    expect(formatBuildDimensions(50, 40.04)).toBe("50 × 40 ft");
    expect(formatBuildDimensions(12.25, 8)).toBe("12.3 × 8 ft");
  });

  it("derives dimensions in feet from the plan", () => {
    const parsed = parseBuildPayload({ plan: createPlan(), imageUrl: null });
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.value.widthFeet).toBeCloseTo(50, 5);
    expect(parsed.value.lengthFeet).toBeCloseTo(40, 5);
    expect(parsed.value.imageUrl).toBeNull();
  });

  it("prefers the entered garden size over the image extent", () => {
    const base = createPlan();
    const plan = {
      ...base,
      yardImage: {
        ...base.yardImage,
        gardenSizeFeet: { width: 17, length: 25 },
      },
    };
    const parsed = parseBuildPayload({ plan, imageUrl: null });
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.value.widthFeet).toBe(17);
    expect(parsed.value.lengthFeet).toBe(25);
  });

  it("accepts same-site paths and https image URLs", () => {
    const plan = createPlan();
    for (const imageUrl of [
      "/api/irrigation/location/image?lat=1&lon=2",
      "https://res.cloudinary.com/demo/image/upload/a.png",
    ]) {
      const parsed = parseBuildPayload({ plan, imageUrl });
      expect("value" in parsed && parsed.value.imageUrl).toBe(imageUrl);
    }
  });

  it.each([
    ["http://example.com/a.png"],
    ["//example.com/a.png"],
    ["javascript:alert(1)"],
    ["data:image/svg+xml;base64,AAAA"],
  ])("rejects unsafe image URL %s", imageUrl => {
    expect(parseBuildPayload({ plan: createPlan(), imageUrl })).toEqual({
      error: "The build image URL is invalid.",
    });
  });

  it.each([
    [null],
    [{}],
    [{ plan: { schemaVersion: 2, nodes: [], edges: [] } }],
    [{ plan: { ...createPlan(), nodes: "nope" } }],
    [{ plan: { ...createPlan(), yardImage: null } }],
  ])("rejects invalid payload %#", body => {
    expect("error" in parseBuildPayload(body)).toBe(true);
  });
});
