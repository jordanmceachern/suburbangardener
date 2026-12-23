import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import IrrigationPlanner from "@/components/irrigation/IrrigationPlanner";
import { createEmptyPlan } from "@/lib/irrigation/types";

jest.mock("next/dynamic", () => () => {
  const CanvasStub = ({
    onCrop,
    onUndo,
    onRedo,
    canUndo,
    plan,
    imageUrl,
    cropError,
  }: {
    onCrop: (
      _region: { x: number; y: number; width: number; height: number },
      _rotationDegrees: number
    ) => Promise<boolean>;
    onUndo: () => void;
    onRedo: () => void;
    canUndo: boolean;
    plan: { nodes: unknown[]; yardImage: { calibration: unknown } | null };
    imageUrl: string | null;
    cropError?: string;
  }) => (
    <>
      {cropError && <p role="alert">{cropError}</p>}
      <p data-testid="canvas-state">
        {plan.nodes.length} nodes |{" "}
        {plan.yardImage?.calibration ? "calibrated" : "uncalibrated"} |{" "}
        {imageUrl}
      </p>
      <button
        type="button"
        onClick={() => void onCrop({ x: 0, y: 0, width: 5, height: 4 }, 15)}
      >
        stub crop
      </button>
      <button type="button" disabled={!canUndo} onClick={onUndo}>
        stub undo
      </button>
      <button type="button" onClick={onRedo}>
        stub redo
      </button>
    </>
  );
  return CanvasStub;
});

jest.mock("@/lib/auth-nextauth", () => ({
  useAuth: () => ({ isAuthenticated: true, isLoading: false }),
}));

jest.mock("@/lib/irrigation/cropImage", () => ({
  cropImageToBlob: jest.fn(async () => new Blob(["x"], { type: "image/jpeg" })),
}));

const buildPlan = () => ({
  ...createEmptyPlan(),
  nodes: [
    {
      id: "n1",
      kind: "source" as const,
      label: "Tap",
      position: { x: 1, y: 1 },
    },
  ],
  yardImage: {
    fileName: "garden.jpg",
    naturalWidthPx: 1000,
    naturalHeightPx: 800,
    calibration: {
      firstPointPx: { xPx: 0, yPx: 0 },
      secondPointPx: { xPx: 1000, yPx: 0 },
      knownDistance: 10,
      metersPerPixel: 0.01,
    },
  },
});

const jsonResponse = (body: unknown, ok = true) =>
  Promise.resolve({ ok, json: async () => body } as Response);

describe("IrrigationPlanner cropping a persisted image", () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    global.URL.createObjectURL = jest.fn(() => "blob:cropped");
    global.URL.revokeObjectURL = jest.fn();
    fetchMock = jest.fn((url: string, init?: { method?: string }) => {
      if (init?.method === "PUT") return jsonResponse({ id: "b1" });
      return jsonResponse({
        build: {
          id: "b1",
          plan: buildPlan(),
          imageUrl: "/api/irrigation/location/image?lat=1&lon=2",
        },
      });
    });
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  const openAndCrop = async () => {
    render(<IrrigationPlanner buildId="b1" />);
    fireEvent.click(await screen.findByText("stub crop"));
  };

  it("crops without uploading the image to Cloudinary", async () => {
    await openAndCrop();

    await waitFor(() =>
      expect(screen.getByTestId("canvas-state")).toHaveTextContent(
        "blob:cropped"
      )
    );
    expect(
      fetchMock.mock.calls.some(([url]) => url === "/api/irrigation/image")
    ).toBe(false);
  });

  it("restarts to the same calibrated image after a 1.5s confirmation delay", async () => {
    render(<IrrigationPlanner buildId="b1" />);
    const restart = await screen.findByRole("button", {
      name: "Restart Build",
    });
    expect(screen.getByTestId("canvas-state")).toHaveTextContent(
      "1 nodes | calibrated | /api/irrigation/location/image"
    );

    fireEvent.click(restart);
    const confirm = screen.getByRole("button", {
      name: "Are you sure?",
    });
    expect(confirm).toBeDisabled();
    await waitFor(() => expect(confirm).toBeEnabled(), { timeout: 2500 });

    fireEvent.click(confirm);
    expect(screen.getByTestId("canvas-state")).toHaveTextContent(
      "0 nodes | calibrated | /api/irrigation/location/image"
    );
    expect(screen.getByText("stub crop")).toBeInTheDocument();
  }, 10000);

  it("keeps undo history across a crop and restores the original image on undo", async () => {
    const original = "/api/irrigation/location/image?lat=1&lon=2";
    await openAndCrop();
    const state = screen.getByTestId("canvas-state");
    await waitFor(() => expect(state).toHaveTextContent("blob:cropped"));

    const undo = screen.getByRole("button", { name: "stub undo" });
    expect(undo).toBeEnabled();
    fireEvent.click(undo);
    expect(state).toHaveTextContent(original);
    expect(state).not.toHaveTextContent("blob:cropped");

    fireEvent.click(screen.getByRole("button", { name: "stub redo" }));
    expect(state).toHaveTextContent("blob:cropped");
  }, 10000);
});
