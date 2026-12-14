import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { sendFeedbackEmail } from "@/lib/emailService";

const FEEDBACK_LIMIT = 500;

/** Sends authenticated site feedback to the site owner. */
export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!session?.user?.id || !email) {
    return NextResponse.json(
      { error: "Sign in to send feedback." },
      { status: 401 }
    );
  }

  try {
    const body = (await request.json()) as { message?: unknown };
    const message = typeof body.message === "string" ? body.message.trim() : "";

    if (!message) {
      return NextResponse.json(
        { error: "Enter a message before sending." },
        { status: 400 }
      );
    }
    if (message.length > FEEDBACK_LIMIT) {
      return NextResponse.json(
        { error: `Feedback must be ${FEEDBACK_LIMIT} characters or fewer.` },
        { status: 400 }
      );
    }

    const result = await sendFeedbackEmail({ email, message });
    if (!result.success) {
      return NextResponse.json(
        { error: "Unable to send feedback right now. Please try again later." },
        { status: 503 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Feedback submission error:", error);
    return NextResponse.json(
      { error: "Unable to send feedback right now." },
      { status: 500 }
    );
  }
}
