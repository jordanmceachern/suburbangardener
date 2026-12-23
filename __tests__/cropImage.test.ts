import { cropImageToBlob } from "@/lib/irrigation/cropImage";

const crossOriginByUrl = new Map<string, string | null>();

class FakeImage {
  crossOrigin: string | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(url: string) {
    crossOriginByUrl.set(url, this.crossOrigin);
    this.onerror?.();
  }
}

const crossOriginFor = async (url: string) => {
  await cropImageToBlob({
    url,
    widthPx: 10,
    heightPx: 10,
    region: { x: 0, y: 0, width: 5, height: 5 },
    rotationDegrees: 0,
    mimeType: "image/png",
  }).catch(() => undefined);
  return crossOriginByUrl.get(url);
};

describe("cropImageToBlob CORS", () => {
  beforeEach(() => {
    crossOriginByUrl.clear();
    jest
      .spyOn(window, "Image")
      .mockImplementation(() => new FakeImage() as unknown as HTMLImageElement);
  });

  afterEach(() => jest.restoreAllMocks());

  it("requests CORS for Cloudinary images", async () => {
    expect(
      await crossOriginFor("https://res.cloudinary.com/demo/image/upload/a.png")
    ).toBe("anonymous");
  });

  it.each([
    "blob:http://localhost/abc",
    "/api/irrigation/location/image?lat=1&lon=2",
    "https://evil.example.com/a.png",
    "https://res.cloudinary.com.evil.example.com/a.png",
  ])("does not request CORS for %s", async url => {
    expect(await crossOriginFor(url)).toBeNull();
  });
});
