import { NextResponse } from "next/server";
import { skipSimulatedDays } from "@/lib/demo-ops";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const result = await skipSimulatedDays(3);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to advance simulated clock.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
