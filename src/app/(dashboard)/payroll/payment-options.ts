export const paymentMethods = {
  CASH: "Cash",
  MOBILE_MONEY: "Mobile Money",
  BANK_TRANSFER: "Bank Transfer",
};
export type PaymentAction =
  "RECORD" | "RECEIVED" | "DISPUTED" | "CONFIRMED" | "REPLACED" | "VOIDED";
