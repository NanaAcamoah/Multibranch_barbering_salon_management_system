"use server";

import { revalidatePath } from "next/cache";
import { replaceSale, voidSale, type Replacement } from "@/server/services/transactions";

export async function submitCorrection(
  id: string,
  reason: string,
  change: { kind: "void" } | { kind: "replace"; quote: Replacement },
) {
  const result =
    change?.kind === "void"
      ? await voidSale(id, reason)
      : await replaceSale(id, reason, change?.quote);
  if ("id" in result) {
    revalidatePath("/transactions");
    revalidatePath("/transactions/" + id);
    revalidatePath("/pos");
    revalidatePath("/dashboard");
    revalidatePath("/performance");
    revalidatePath("/earnings");
  } else if (result.refresh) revalidatePath("/transactions/" + id);
  return result;
}
