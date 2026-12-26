import { NextResponse } from "next/server";
import { z } from "zod";
import { clearNeedsReviewFlag } from "@/lib/demo-ops";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid invoice ID." }, { status: 400 });
    }

    const result = await clearNeedsReviewFlag(id);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to clear review flag.";
    const status = message.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
