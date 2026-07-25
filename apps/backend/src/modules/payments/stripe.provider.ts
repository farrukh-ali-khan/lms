import Stripe from "stripe";
import { env } from "../../config/env";
import { AppError } from "../../utils/AppError";
import type {
  PaymentProvider,
  InitiatePaymentParams,
  InitiatePaymentResult,
  VerifyPaymentResult,
} from "./payment-provider.interface";

const stripe = new Stripe(env.STRIPE_SECRET_KEY || "sk_test_placeholder", {
  apiVersion: "2024-06-20",
});

export class StripeProvider implements PaymentProvider {
  async initiate(params: InitiatePaymentParams): Promise<InitiatePaymentResult> {
    if (!env.STRIPE_SECRET_KEY) {
      throw new AppError("Stripe is not configured — set STRIPE_SECRET_KEY in .env", 503);
    }

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: params.currency,
            unit_amount: Math.round(params.amount * 100), // Stripe expects smallest unit (cents)
            product_data: { name: `Course enrollment: ${params.courseId}` },
          },
          quantity: 1,
        },
      ],
      customer_email: params.studentEmail,
      metadata: { courseId: params.courseId, studentId: params.studentId },
      success_url: `${env.CLIENT_URL}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.CLIENT_URL}/payment/cancelled`,
    });

    return { checkoutUrl: session.url!, providerReference: session.id };
  }

  async verify(providerReference: string): Promise<VerifyPaymentResult> {
    const session = await stripe.checkout.sessions.retrieve(providerReference);

    const status =
      session.payment_status === "paid"
        ? "SUCCEEDED"
        : session.status === "expired"
          ? "FAILED"
          : "PENDING";

    return {
      status,
      providerReference,
      amount: (session.amount_total ?? 0) / 100,
    };
  }

  async refund(providerReference: string): Promise<void> {
    const session = await stripe.checkout.sessions.retrieve(providerReference);
    if (!session.payment_intent) throw new AppError("No payment intent found for refund", 400);

    await stripe.refunds.create({
      payment_intent: session.payment_intent as string,
    });
  }
}

export const paymentProvider: PaymentProvider = new StripeProvider();
