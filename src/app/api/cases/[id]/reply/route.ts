import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpStatusError, processClientReply } from "@/lib/agent";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();
const replyBodySchema = z.object({
  body: z.string().trim().min(1, "Reply cannot be empty").max(1500),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid invoice ID." }, { status: 400 });
    }

    const parsed = replyBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 }
      );
    }

    const result = await processClientReply(id, parsed.data.body);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof HttpStatusError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : "Failed to process reply.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
