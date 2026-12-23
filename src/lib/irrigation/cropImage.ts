export interface CropRegionPx {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CropImageOptions {
  url: string;
  /** Natural size the plan image is stretched to before cropping. */
  widthPx: number;
  heightPx: number;
  region: CropRegionPx;
  /** Clockwise rotation about the image centre, matching the canvas preview. */
  rotationDegrees: number;
  mimeType: "image/png" | "image/jpeg";
}

const BACKGROUND_COLOUR = "#eef3e6";
const CORS_IMAGE_HOSTS = ["res.cloudinary.com"];

/** Loads an image for canvas drawing, requesting CORS access only from trusted image hosts. */
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    if (
      CORS_IMAGE_HOSTS.includes(new URL(url, window.location.href).hostname)
    ) {
      image.crossOrigin = "anonymous";
    }
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The image could not be loaded."));
    image.src = url;
  });
}

/** Renders a region of the (optionally rotated) plan image into a new image blob. */
export async function cropImageToBlob({
  url,
  widthPx,
  heightPx,
  region,
  rotationDegrees,
  mimeType,
}: CropImageOptions): Promise<Blob> {
  const image = await loadImage(url);
  const canvas = document.createElement("canvas");
  canvas.width = region.width;
  canvas.height = region.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Cropping is not supported in this browser.");

  context.fillStyle = BACKGROUND_COLOUR;
  context.fillRect(0, 0, region.width, region.height);
  context.translate(-region.x, -region.y);
  context.translate(widthPx / 2, heightPx / 2);
  context.rotate((rotationDegrees * Math.PI) / 180);
  context.drawImage(image, -widthPx / 2, -heightPx / 2, widthPx, heightPx);

  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        blob =>
          blob ? resolve(blob) : reject(new Error("Unable to crop the image.")),
        mimeType,
        0.92
      );
    } catch {
      reject(
        new Error(
          "This image is hosted on another origin and cannot be cropped. Upload it from your device to crop it."
        )
      );
    }
  });
}
