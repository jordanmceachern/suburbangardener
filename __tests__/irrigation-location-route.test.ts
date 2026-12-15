jest.mock("next/server", () => ({
  NextResponse: {
    json: jest.fn((body, init) => ({
      status: init?.status ?? 200,
      json: async () => body,
    })),
  },
}));

import { GET } from "@/app/api/irrigation/location/route";

const mockedFetch = jest.fn();
const originalKey = process.env.GEOAPIFY_API_KEY;

const request = (search: string) =>
  ({
    url: `http://localhost:4000/api/irrigation/location?${search}`,
  }) as Request;

const geoapifyResponse = (results: unknown[]) => ({
  ok: true,
  json: async () => ({ results }),
});

describe("irrigation location route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = mockedFetch;
    process.env.GEOAPIFY_API_KEY = "test-key";
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterAll(() => {
    process.env.GEOAPIFY_API_KEY = originalKey;
  });

  it("returns only complete Canadian street addresses as suggestions", async () => {
    mockedFetch.mockResolvedValue(
      geoapifyResponse([
        {
          formatted: "123 Main Street, Toronto, ON, Canada",
          lat: 43.65,
          lon: -79.38,
          housenumber: "123",
          street: "Main Street",
        },
        {
          formatted: "Main Street, Toronto, ON, Canada",
          lat: 43.66,
          lon: -79.39,
          street: "Main Street",
        },
      ])
    );

    const response = await GET(request("query=123%20Main"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      suggestions: [
        {
          displayName: "123 Main Street, Toronto, ON, Canada",
          latitude: 43.65,
          longitude: -79.38,
        },
      ],
    });
    const calledUrl = mockedFetch.mock.calls[0][0] as URL;
    expect(calledUrl.searchParams.get("filter")).toBe("countrycode:ca");
    expect(calledUrl.searchParams.get("text")).toBe("123 Main");
    expect(calledUrl.searchParams.get("apiKey")).toBe("test-key");
  });

  it("returns 503 without calling the provider when the key is missing", async () => {
    delete process.env.GEOAPIFY_API_KEY;

    const response = await GET(request("query=123%20Main"));

    expect(response.status).toBe(503);
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("returns 502 when the provider fails", async () => {
    mockedFetch.mockResolvedValue({ ok: false, status: 429 });

    const response = await GET(request("query=123%20Main"));

    expect(response.status).toBe(502);
  });

  it("rejects overly long queries", async () => {
    const response = await GET(request(`query=${"a".repeat(201)}`));

    expect(response.status).toBe(400);
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("returns image details for selected coordinates", async () => {
    const response = await GET(
      request("lat=43.65&lon=-79.38&name=123%20Main%20Street")
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      displayName: "123 Main Street",
      latitude: 43.65,
      longitude: -79.38,
      naturalWidthPx: 1024,
      naturalHeightPx: 768,
    });
    expect(body.imageUrl).toContain("/api/irrigation/location/image?");
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("rejects missing or out-of-range coordinates", async () => {
    expect((await GET(request("lat=43.65"))).status).toBe(400);
    expect((await GET(request("lat=91&lon=0"))).status).toBe(400);
    expect((await GET(request("lat=abc&lon=0"))).status).toBe(400);
  });
});
