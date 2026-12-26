import { NextResponse } from "next/server";
import { z } from "zod";
import { processSimulatedPayment } from "@/lib/demo-ops";
import { PaymentError } from "@/lib/payments";

export const dynamic = "force-dynamic";

const payBodySchema = z.object({
  amountPaise: z.number().int().positive("Payment amount must be greater than zero."),
  idempotencyKey: z.string().trim().min(6, "Invalid idempotency key.").max(128),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const cleanedToken = token.trim();
    if (!cleanedToken) {
      return NextResponse.json({ error: "Invalid payment token." }, { status: 400 });
    }

    const parsed = payBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 }
      );
    }

    const result = await processSimulatedPayment({
      payToken: cleanedToken,
      amountPaise: parsed.data.amountPaise,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof PaymentError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : "Payment simulation failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
