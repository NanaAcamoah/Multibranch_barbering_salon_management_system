"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveBranch } from "@/server/services/branches";

export type BranchFormState = {
  error?: string;
  fieldErrors?: Partial<Record<"name" | "code" | "location" | "contactNumber", string>>;
};

export async function saveBranchDetails(
  branchId: string | null,
  _previousState: BranchFormState,
  data: FormData,
): Promise<BranchFormState> {
  function readText(field: string) {
    const entry = data.get(field);
    return typeof entry === "string" ? entry.trim() : "";
  }

  const values = {
    name: readText("name"),
    code: readText("code").toUpperCase(),
    location: readText("location"),
    contactNumber: readText("contactNumber"),
    description: readText("description") || null,
  };
  const fieldErrors: BranchFormState["fieldErrors"] = {};
  if (!values.name) fieldErrors.name = "Enter a branch name.";
  if (!values.code) fieldErrors.code = "Enter a branch code.";
  if (!values.location) fieldErrors.location = "Enter a location.";
  if (!values.contactNumber) fieldErrors.contactNumber = "Enter a contact number.";
  if (Object.keys(fieldErrors).length) return { fieldErrors };

  const result = await saveBranch(
    branchId === null ? { type: "create", values } : { type: "edit", id: branchId, values },
  );
  if (result === "duplicate-code") {
    return { fieldErrors: { code: "Another branch already uses this code." } };
  }
  if (result === "save-failed") return { error: "Could not save the branch. Try again." };
  if (!result) return { error: "This branch could not be found." };

  revalidatePath("/branches");
  redirect("/branches");
}

export async function changeBranchStatus(
  branchId: string,
  status: string,
): Promise<BranchFormState> {
  if (status !== "ACTIVE" && status !== "INACTIVE") {
    return { error: "Choose a valid branch status." };
  }

  const result = await saveBranch({ type: "status", id: branchId, values: { status } });
  if (result === "save-failed" || result === "duplicate-code") {
    return { error: "Could not change the branch status. Try again." };
  }
  if (!result) return { error: "This branch could not be found." };

  revalidatePath("/branches");
  redirect("/branches");
}
