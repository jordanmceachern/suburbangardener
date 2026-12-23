import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import IrrigationCanvas from "@/components/irrigation/IrrigationCanvas";
import { createEmptyPlan } from "@/lib/irrigation/types";

jest.mock("react-konva", () => {
  const Passthrough = ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  );
  return {
    Circle: Passthrough,
    Group: Passthrough,
    Image: Passthrough,
    Layer: Passthrough,
    Line: Passthrough,
    Rect: Passthrough,
    Stage: Passthrough,
    Text: Passthrough,
  };
});

const plan = {
  ...createEmptyPlan(),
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
};

const renderCanvas = (cropError?: string) =>
  render(
    <IrrigationCanvas
      plan={plan}
      imageUrl={null}
      mode="idle"
      selection={null}
      connectingFrom={null}
      calibrationPoints={[]}
      canUndo={false}
      canRedo={false}
      onUndo={jest.fn()}
      onRedo={jest.fn()}
      onCrop={jest.fn(async () => true)}
      cropError={cropError}
      onBackgroundPoint={jest.fn()}
      onMoveNode={jest.fn()}
      onSelectNode={jest.fn()}
      onSelectEdge={jest.fn()}
      onConnectNode={jest.fn()}
    />
  );

describe("IrrigationCanvas crop controls", () => {
  beforeEach(() => {
    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  });

  it("disables cropping while zoomed in and explains why", () => {
    renderCanvas();
    const crop = screen.getByRole("button", { name: "Crop image" });
    expect(crop).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));

    const disabled = screen.getByRole("button", {
      name: "Zoom out to use crop",
    });
    expect(disabled).toBeDisabled();
    expect(disabled).toHaveTextContent("Zoom out to use crop");

    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    expect(screen.getByRole("button", { name: "Crop image" })).toBeEnabled();
  });

  it("styles Cancel crop as the danger button", () => {
    renderCanvas();
    fireEvent.click(screen.getByRole("button", { name: "Crop image" }));
    expect(screen.getByRole("button", { name: "Cancel crop" })).toHaveClass(
      "bg-[#dc2626]"
    );
  });

  it("shows why a crop failed", () => {
    renderCanvas("Unable to save the yard image.");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Unable to save the yard image."
    );
  });
});
