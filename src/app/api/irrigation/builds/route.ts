import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  MAX_BUILDS_PER_USER,
  parseBuildPayload,
} from "@/lib/irrigation/builds";

/** Lists the signed-in user's irrigation builds, newest first. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const builds = await prisma.irrigationBuild.findMany({
      where: { userId: session.user.id },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        widthFeet: true,
        lengthFeet: true,
        updatedAt: true,
      },
    });
    return NextResponse.json({ builds });
  } catch (error) {
    console.error("Irrigation builds list error:", error);
    return NextResponse.json(
      { error: "Unable to load your irrigation builds." },
      { status: 500 }
    );
  }
}

/** Creates a new irrigation build for the signed-in user. */
export async function POST(request: Request) {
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
    const count = await prisma.irrigationBuild.count({
      where: { userId: session.user.id },
    });
    if (count >= MAX_BUILDS_PER_USER) {
      return NextResponse.json(
        { error: "You have reached the maximum number of saved builds." },
        { status: 409 }
      );
    }

    const { plan, imageUrl, widthFeet, lengthFeet } = parsed.value;
    const build = await prisma.irrigationBuild.create({
      data: {
        userId: session.user.id,
        widthFeet,
        lengthFeet,
        imageUrl,
        plan: plan as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    return NextResponse.json({ id: build.id }, { status: 201 });
  } catch (error) {
    console.error("Irrigation build create error:", error);
    return NextResponse.json(
      { error: "Unable to save your irrigation build." },
      { status: 500 }
    );
  }
}
