import { NextResponse } from "next/server";
import { runAgentLoop } from "@/lib/agent";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const summary = await runAgentLoop();
    return NextResponse.json(summary);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Agent run failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
