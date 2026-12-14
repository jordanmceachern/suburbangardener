import { NextResponse } from "next/server";

const IMAGE_WIDTH_PX = 1024;
const IMAGE_HEIGHT_PX = 768;
const IMAGE_WIDTH_METRES = 120;
const IMAGE_HEIGHT_METRES = 90;
const METRES_PER_LATITUDE_DEGREE = 110_540;
const METRES_PER_LONGITUDE_DEGREE_AT_EQUATOR = 111_320;

/** Streams a key-free Esri World Imagery view centred on the requested coordinates. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const latitude = Number(url.searchParams.get("lat"));
  const longitude = Number(url.searchParams.get("lon"));

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return NextResponse.json(
      { error: "Valid latitude and longitude are required." },
      { status: 400 }
    );
  }

  const latitudeDelta = IMAGE_HEIGHT_METRES / METRES_PER_LATITUDE_DEGREE / 2;
  const longitudeDelta =
    IMAGE_WIDTH_METRES /
    (METRES_PER_LONGITUDE_DEGREE_AT_EQUATOR *
      Math.max(0.01, Math.cos((latitude * Math.PI) / 180))) /
    2;
  const bbox = [
    longitude - longitudeDelta,
    latitude - latitudeDelta,
    longitude + longitudeDelta,
    latitude + latitudeDelta,
  ].join(",");

  const imageryUrl = new URL(
    "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export"
  );
  imageryUrl.searchParams.set("bbox", bbox);
  imageryUrl.searchParams.set("bboxSR", "4326");
  imageryUrl.searchParams.set("imageSR", "4326");
  imageryUrl.searchParams.set("size", `${IMAGE_WIDTH_PX},${IMAGE_HEIGHT_PX}`);
  imageryUrl.searchParams.set("format", "jpg");
  imageryUrl.searchParams.set("transparent", "false");
  imageryUrl.searchParams.set("f", "image");

  try {
    const response = await fetch(imageryUrl, {
      headers: { "User-Agent": "SuburbanGardener irrigation planner/1.0" },
      next: { revalidate: 86400 },
    });
    if (!response.ok) {
      return NextResponse.json(
        { error: "Satellite imagery is temporarily unavailable." },
        { status: 502 }
      );
    }

    return new NextResponse(response.body, {
      headers: {
        "Content-Type": response.headers.get("content-type") ?? "image/jpeg",
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch (error) {
    console.error("Irrigation imagery fetch error:", error);
    return NextResponse.json(
      { error: "Unable to load satellite imagery." },
      { status: 502 }
    );
  }
}
