"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSuperAdmin } from "@/server/auth/require-active-user";
import { deleteCatalogueItem, saveCategory, saveService } from "@/server/services/catalogue";
import { getProfilePictureError } from "../workers/profile-picture";

export type CatalogueFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const priceError =
  "Enter a positive GHS price up to 21,474,836.47 with at most two decimal places.";

export async function removeCatalogueItem(
  kind: "category" | "service",
  id: string,
  version: string,
  serviceVersions: Record<string, string>,
): Promise<CatalogueFormState> {
  await requireSuperAdmin();
  if (
    !uuid.test(id) ||
    (kind !== "category" && kind !== "service") ||
    typeof version !== "string" ||
    !serviceVersions ||
    typeof serviceVersions !== "object"
  ) {
    return { error: "Invalid catalogue item. Reload the page and try again." };
  }
  const result = await deleteCatalogueItem(kind, id, version, serviceVersions);
  if (result === "changed")
    return { error: "The catalogue changed. Reload the page and review it before deleting." };
  if (result !== "deleted") return { error: "Could not delete the " + kind + ". Try again." };
  revalidatePath("/services");
  revalidatePath("/pos");
  redirect("/services?deleted=" + kind);
}

function text(data: FormData, field: string) {
  const value = data.get(field);
  return typeof value === "string" ? value.trim() : "";
}

function parsePrice(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const price = Number(whole + fraction.padEnd(2, "0"));
  return price > 0 && price <= 2147483647 ? price : null;
}

export async function saveCatalogueItem(
  kind: "category" | "service",
  id: string,
  version: string | null,
  data: FormData,
): Promise<CatalogueFormState> {
  await requireSuperAdmin();
  if (!uuid.test(id) || (kind !== "category" && kind !== "service")) {
    return { error: "Invalid catalogue item. Reload the page and try again." };
  }
  const name = text(data, "name");
  const active = data.get("active") === "on";
  const fieldErrors: Record<string, string> = {};
  if (!name || name.length > 120) fieldErrors.name = "Enter a name up to 120 characters.";
  const common = { id, version, name, active };
  const categoryId = kind === "category" ? id : text(data, "categoryId");
  let result;
  if (kind === "category") {
    if (fieldErrors.name) return { fieldErrors };
    result = await saveCategory(common);
  } else {
    const description = text(data, "description") || null;
    const pricePesewas = parsePrice(text(data, "price"));
    if (!uuid.test(categoryId)) fieldErrors.categoryId = "Choose a category.";
    if (description && description.length > 500)
      fieldErrors.description = "Use 500 characters or fewer.";
    if (pricePesewas === null) fieldErrors.price = priceError;
    const file = data.get("picture");
    // An unselected file input can arrive through a Server Action with the name "undefined".
    const picture =
      file instanceof File && (file.size || (file.name && file.name !== "undefined"))
        ? file
        : undefined;
    const pictureError = picture ? getProfilePictureError(picture) : undefined;
    if (pictureError)
      fieldErrors.picture = picture?.size ? pictureError : "Choose a nonempty image.";
    const settings = [];
    for (const branchId of data.getAll("branchIds")) {
      if (typeof branchId !== "string" || !uuid.test(branchId)) {
        return { error: "Invalid branch. Reload the page and try again." };
      }
      const field = "price-" + branchId;
      const amount = text(data, field);
      const override = amount ? parsePrice(amount) : null;
      if (amount && override === null) fieldErrors[field] = priceError;
      settings.push({
        branchId,
        available: data.get("available-" + branchId) === "on",
        pricePesewas: override,
      });
    }
    if (pricePesewas === null || Object.keys(fieldErrors).length) return { fieldErrors };
    result = await saveService({
      ...common,
      categoryId,
      description,
      pricePesewas,
      picture,
      removePicture: data.get("removePicture") === "on",
      settings,
    });
  }

  switch (result) {
    case "changed":
      return {
        error: "The catalogue or branch list changed. Reload the page before editing again.",
      };
    case "invalid-category":
      return { fieldErrors: { categoryId: "Choose an existing category." } };
    case "invalid-picture":
      return { fieldErrors: { picture: "Choose a valid JPEG, PNG, or WebP image." } };
    case "upload-failed":
      return { fieldErrors: { picture: "Upload failed. Try again or discard the new photo." } };
    case "saved":
      revalidatePath("/services");
      redirect(`/services?saved=${kind}&expanded=${categoryId}`);
    default:
      return { error: "Could not save the " + kind + ". Try again." };
  }
}
