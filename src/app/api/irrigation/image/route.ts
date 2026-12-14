import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { uploadImageToCloudinary, validateImageUpload } from "@/lib/cloudinary";

/** Checks whether an unknown form value can be handled as an uploaded file. */
function isFileLike(value: unknown): value is Blob {
  return typeof Blob !== "undefined" && value instanceof Blob
    ? true
    : !!value &&
        typeof value === "object" &&
        "name" in value &&
        "type" in value &&
        typeof (value as { arrayBuffer?: unknown }).arrayBuffer === "function";
}

/** Validates and stores an authenticated user's irrigation yard image. */
export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Sign in to save a yard image." },
      { status: 401 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!isFileLike(file)) {
      return NextResponse.json(
        { error: "A valid image file is required." },
        { status: 400 }
      );
    }

    const validationError = validateImageUpload(file);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const ownerFolder = String(session.user.id).replace(/[^a-zA-Z0-9_-]/g, "-");
    const url = await uploadImageToCloudinary(
      file,
      `SuburbanGardener/Irrigation/${ownerFolder}`
    );

    return NextResponse.json({ url });
  } catch (error) {
    console.error("Irrigation image upload error:", error);
    return NextResponse.json(
      { error: "Unable to save the yard image. Please try again." },
      { status: 500 }
    );
  }
}
