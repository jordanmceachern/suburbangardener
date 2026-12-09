jest.mock("next-auth", () => ({
  getServerSession: jest.fn(),
}));

jest.mock("next/server", () => ({
  NextResponse: {
    json: jest.fn((body, init) => ({
      status: init?.status ?? 200,
      json: async () => body,
    })),
  },
}));

jest.mock("@/lib/cloudinary", () => ({
  uploadImageToCloudinary: jest
    .fn()
    .mockResolvedValue("https://example.com/yard.png"),
  validateImageUpload: jest.fn(() => null),
}));

import { getServerSession } from "next-auth";
import { POST } from "@/app/api/irrigation/image/route";
import {
  uploadImageToCloudinary,
  validateImageUpload,
} from "@/lib/cloudinary";

const mockedGetServerSession = getServerSession as jest.Mock;
const mockedUpload = uploadImageToCloudinary as jest.Mock;
const mockedValidate = validateImageUpload as jest.Mock;

describe("irrigation image route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("requires an authenticated user", async () => {
    mockedGetServerSession.mockResolvedValue(null);

    const response = await POST({
      formData: async () => new FormData(),
    } as Request);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: "Sign in to save a yard image.",
    });
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("saves an authenticated user's image in their Cloudinary folder", async () => {
    mockedGetServerSession.mockResolvedValue({ user: { id: "user 123" } });
    const file = new Blob(["yard"], { type: "image/png" });
    Object.defineProperty(file, "name", {
      value: "yard.png",
      configurable: true,
    });

    const response = await POST({
      formData: async () => ({ get: () => file }) as unknown as FormData,
    } as Request);

    expect(response.status).toBe(200);
    expect(mockedValidate).toHaveBeenCalledTimes(1);
    expect(mockedUpload).toHaveBeenCalledWith(
      expect.objectContaining({ type: "image/png" }),
      "SuburbanGardener/Irrigation/user-123"
    );
    expect(await response.json()).toEqual({
      url: "https://example.com/yard.png",
    });
  });
});
