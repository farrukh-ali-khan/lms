export interface InitiatePaymentParams {
  amount: number; // in smallest currency unit is handled inside the provider
  currency: string;
  courseId: string;
  studentId: string;
  studentEmail: string;
}

export interface InitiatePaymentResult {
  checkoutUrl: string;
  providerReference: string; // Stripe session id, etc.
}

export interface VerifyPaymentResult {
  status: "SUCCEEDED" | "FAILED" | "PENDING";
  providerReference: string;
  amount: number;
}

export interface PaymentProvider {
  initiate(params: InitiatePaymentParams): Promise<InitiatePaymentResult>;
  verify(providerReference: string): Promise<VerifyPaymentResult>;
  refund(providerReference: string): Promise<void>;
}
