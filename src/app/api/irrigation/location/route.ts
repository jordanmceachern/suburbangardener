import { NextResponse } from "next/server";

const IMAGE_WIDTH_PX = 1024;
const IMAGE_HEIGHT_PX = 768;
const IMAGE_WIDTH_METRES = 120;
const MAX_QUERY_LENGTH = 200;
const MAX_SUGGESTIONS = 5;
// Fetched above the display limit because incomplete addresses are filtered out afterwards.
const SUGGESTION_FETCH_LIMIT = 10;

interface GeoapifyResult {
  formatted?: string;
  lat?: number;
  lon?: number;
  housenumber?: string;
  street?: string;
}

/** Returns address suggestions for `query`, or the satellite image details for a selected `lat`/`lon`. */
export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams;
  const query = searchParams.get("query")?.trim();

  if (query !== undefined) {
    return getSuggestions(query);
  }

  const rawLatitude = searchParams.get("lat");
  const rawLongitude = searchParams.get("lon");
  const latitude = Number(rawLatitude);
  const longitude = Number(rawLongitude);
  if (
    !rawLatitude ||
    !rawLongitude ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return NextResponse.json(
      { error: "Select an address from the suggestions." },
      { status: 400 }
    );
  }

  const imageUrl = new URL("/api/irrigation/location/image", request.url);
  imageUrl.searchParams.set("lat", String(latitude));
  imageUrl.searchParams.set("lon", String(longitude));

  return NextResponse.json({
    displayName: searchParams.get("name")?.trim().slice(0, 300),
    latitude,
    longitude,
    imageUrl: imageUrl.toString(),
    naturalWidthPx: IMAGE_WIDTH_PX,
    naturalHeightPx: IMAGE_HEIGHT_PX,
    metersPerPixel: IMAGE_WIDTH_METRES / IMAGE_WIDTH_PX,
  });
}

/** Looks up complete Canadian street addresses that match the partially typed text. */
async function getSuggestions(query: string) {
  if (!query) {
    return NextResponse.json(
      { error: "Enter an address to search for." },
      { status: 400 }
    );
  }
  if (query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json(
      {
        error: `Address searches must be ${MAX_QUERY_LENGTH} characters or fewer.`,
      },
      { status: 400 }
    );
  }

  const apiKey = process.env.GEOAPIFY_API_KEY;
  if (!apiKey) {
    console.error("GEOAPIFY_API_KEY is not configured.");
    return NextResponse.json(
      { error: "Address search is not available right now." },
      { status: 503 }
    );
  }

  const autocompleteUrl = new URL(
    "https://api.geoapify.com/v1/geocode/autocomplete"
  );
  autocompleteUrl.searchParams.set("text", query);
  autocompleteUrl.searchParams.set("format", "json");
  autocompleteUrl.searchParams.set("filter", "countrycode:ca");
  autocompleteUrl.searchParams.set("limit", String(SUGGESTION_FETCH_LIMIT));
  autocompleteUrl.searchParams.set("apiKey", apiKey);

  try {
    const response = await fetch(autocompleteUrl, { cache: "no-store" });
    if (!response.ok) {
      console.error(
        "Geoapify autocomplete failed with status",
        response.status
      );
      return NextResponse.json(
        { error: "The address service is temporarily unavailable." },
        { status: 502 }
      );
    }

    const { results = [] } = (await response.json()) as {
      results?: GeoapifyResult[];
    };
    const suggestions = results
      .filter(
        result =>
          result.housenumber &&
          result.street &&
          result.formatted &&
          Number.isFinite(result.lat) &&
          Number.isFinite(result.lon)
      )
      .slice(0, MAX_SUGGESTIONS)
      .map(result => ({
        displayName: result.formatted as string,
        latitude: result.lat as number,
        longitude: result.lon as number,
      }));

    return NextResponse.json({ suggestions });
  } catch (error) {
    console.error("Irrigation address search error:", error);
    return NextResponse.json(
      { error: "Unable to search addresses. Please try again." },
      { status: 500 }
    );
  }
}
