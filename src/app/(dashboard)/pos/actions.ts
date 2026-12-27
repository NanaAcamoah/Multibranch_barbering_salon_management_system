"use server";

import { revalidatePath } from "next/cache";
import { recordSale, type SaleInput } from "@/server/services/pos";

export async function submitSale(input: SaleInput) {
  const result = await recordSale(input);
  if ("reference" in result || result.refresh) revalidatePath("/pos");
  if ("reference" in result) {
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    revalidatePath("/performance");
    revalidatePath("/earnings");
  }
  return result;
}
