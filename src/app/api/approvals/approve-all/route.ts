import { NextResponse } from "next/server";
import { HttpStatusError, approveAllDrafts } from "@/lib/agent";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const result = await approveAllDrafts();
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof HttpStatusError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : "Approve all failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
