import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseBuildPayload } from "@/lib/irrigation/builds";

type RouteContext = { params: { id: string } };

/** Returns one of the signed-in user's irrigation builds. */
export async function GET(_request: Request, { params }: RouteContext) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const build = await prisma.irrigationBuild.findFirst({
      where: { id: params.id, userId: session.user.id },
      select: { id: true, plan: true, imageUrl: true },
    });
    if (!build) {
      return NextResponse.json({ error: "Build not found." }, { status: 404 });
    }
    return NextResponse.json({ build });
  } catch (error) {
    console.error("Irrigation build load error:", error);
    return NextResponse.json(
      { error: "Unable to load this irrigation build." },
      { status: 500 }
    );
  }
}

/** Updates one of the signed-in user's irrigation builds. */
export async function PUT(request: Request, { params }: RouteContext) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = parseBuildPayload(body);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const { plan, imageUrl, widthFeet, lengthFeet } = parsed.value;
    const result = await prisma.irrigationBuild.updateMany({
      where: { id: params.id, userId: session.user.id },
      data: {
        widthFeet,
        lengthFeet,
        imageUrl,
        plan: plan as unknown as Prisma.InputJsonValue,
      },
    });
    if (result.count === 0) {
      return NextResponse.json({ error: "Build not found." }, { status: 404 });
    }
    return NextResponse.json({ id: params.id });
  } catch (error) {
    console.error("Irrigation build update error:", error);
    return NextResponse.json(
      { error: "Unable to save your irrigation build." },
      { status: 500 }
    );
  }
}

/** Deletes one of the signed-in user's irrigation builds. */
export async function DELETE(_request: Request, { params }: RouteContext) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await prisma.irrigationBuild.deleteMany({
      where: { id: params.id, userId: session.user.id },
    });
    if (result.count === 0) {
      return NextResponse.json({ error: "Build not found." }, { status: 404 });
    }
    return NextResponse.json({ id: params.id });
  } catch (error) {
    console.error("Irrigation build delete error:", error);
    return NextResponse.json(
      { error: "Unable to delete this irrigation build." },
      { status: 500 }
    );
  }
}
