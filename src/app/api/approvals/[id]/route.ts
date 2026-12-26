import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpStatusError, approveDraft, rejectDraft } from "@/lib/agent";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();
const actionBodySchema = z.object({
  decision: z.enum(["approve", "reject"]),
  body: z.string().trim().min(1).max(2000).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid draft ID." }, { status: 400 });
    }

    const parsed = actionBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Body must be { decision: 'approve' | 'reject', body?: string }." },
        { status: 400 }
      );
    }

    if (parsed.data.decision === "reject") {
      const result = await rejectDraft(id);
      return NextResponse.json(result);
    }

    const result = await approveDraft(id, parsed.data.body);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof HttpStatusError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : "Approval action failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
