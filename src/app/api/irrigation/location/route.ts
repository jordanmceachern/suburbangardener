import { NextResponse } from "next/server";

const IMAGE_WIDTH_PX = 1024;
const IMAGE_HEIGHT_PX = 768;
const IMAGE_WIDTH_METRES = 120;

interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
  address?: {
    house_number?: string;
    road?: string;
  };
}

/** Resolves an address to coordinates and returns a satellite image for the surrounding garden area. */
export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams;
  const query = searchParams.get("query")?.trim();
  const suggestionsOnly = searchParams.get("suggestions") === "1";
  if (!query) {
    return NextResponse.json(
      { error: "Enter an address, place, or postcode." },
      { status: 400 }
    );
  }
  if (query.length > 200) {
    return NextResponse.json(
      { error: "Location searches must be 200 characters or fewer." },
      { status: 400 }
    );
  }

  const geocodeUrl = new URL("https://nominatim.openstreetmap.org/search");
  geocodeUrl.searchParams.set("q", query);
  geocodeUrl.searchParams.set("format", "jsonv2");
  geocodeUrl.searchParams.set("limit", "1");
  geocodeUrl.searchParams.set("addressdetails", "1");
  if (suggestionsOnly) {
    geocodeUrl.searchParams.set("limit", "5");
  }

  try {
    const response = await fetch(geocodeUrl, {
      headers: {
        "Accept-Language": request.headers.get("accept-language") ?? "en",
        "User-Agent":
          process.env.NOMINATIM_USER_AGENT ??
          "SuburbanGardener irrigation planner/1.0",
      },
      next: { revalidate: 86400 },
    });
    if (!response.ok) {
      return NextResponse.json(
        { error: "The location service is temporarily unavailable." },
        { status: 502 }
      );
    }

    const results = (await response.json()) as NominatimResult[];
    const matches = results.filter(
      result => result.address?.house_number && result.address.road
    );

    if (suggestionsOnly) {
      return NextResponse.json({
        suggestions: matches.slice(0, 5).map(result => ({
          displayName: result.display_name,
          latitude: Number(result.lat),
          longitude: Number(result.lon),
        })),
      });
    }

    const match =
      matches.find(result => result.display_name === query) ?? matches[0];
    const latitude = Number(match?.lat);
    const longitude = Number(match?.lon);
    if (!match || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return NextResponse.json(
        {
          error: "No matching complete address was found.",
        },
        { status: 404 }
      );
    }

    if (!match.address?.house_number || !match.address.road) {
      return NextResponse.json(
        {
          error: "No matching location was found. Try a more specific address.",
        },
        { status: 404 }
      );
    }

    const metersPerPixel = IMAGE_WIDTH_METRES / IMAGE_WIDTH_PX;
    const imageUrl = new URL("/api/irrigation/location/image", request.url);
    imageUrl.searchParams.set("lat", String(latitude));
    imageUrl.searchParams.set("lon", String(longitude));

    return NextResponse.json({
      displayName: match.display_name,
      latitude,
      longitude,
      imageUrl: imageUrl.toString(),
      naturalWidthPx: IMAGE_WIDTH_PX,
      naturalHeightPx: IMAGE_HEIGHT_PX,
      metersPerPixel,
    });
  } catch (error) {
    console.error("Irrigation location search error:", error);
    return NextResponse.json(
      { error: "Unable to find that location. Please try again." },
      { status: 500 }
    );
  }
}
