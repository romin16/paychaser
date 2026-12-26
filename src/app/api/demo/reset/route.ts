import { NextResponse } from "next/server";
import { resetDemoData } from "@/lib/demo-ops";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const result = await resetDemoData();
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to reset demo data.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
