"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSuperAdmin } from "@/server/auth/require-active-user";
import { branchPinLabel, saveBranch } from "@/server/services/branches";

export type BranchFormState = {
  error?: string;
  fieldErrors?: Partial<
    Record<"name" | "code" | "contactNumber" | "attendanceCoordinates", string>
  >;
};

function validCoordinates(latitude: number, longitude: number) {
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}

export async function lookupBranchAddress(latitude: number, longitude: number) {
  await requireSuperAdmin();
  const apiKey = process.env.GEOAPIFY_API_KEY;
  if (
    !apiKey ||
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !validCoordinates(latitude, longitude)
  ) {
    return null;
  }

  const url = new URL("https://api.geoapify.com/v1/geocode/reverse");
  url.search = new URLSearchParams({
    lat: String(latitude),
    lon: String(longitude),
    format: "geojson",
    type: "street",
    apiKey,
  }).toString();

  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(3_000) });
    if (!response.ok) return null;
    const result: { features?: { properties?: { formatted?: unknown; street?: unknown } }[] } =
      await response.json();
    const place = result.features?.[0]?.properties;
    return typeof place?.street === "string" &&
      place.street.trim() &&
      typeof place.formatted === "string"
      ? place.formatted.trim() || null
      : null;
  } catch {
    return null;
  }
}

export async function saveBranchDetails(
  branchId: string | null,
  _previousState: BranchFormState,
  data: FormData,
): Promise<BranchFormState> {
  function readText(field: string) {
    const entry = data.get(field);
    return typeof entry === "string" ? entry.trim() : "";
  }

  const latitude = readText("attendanceLatitude");
  const longitude = readText("attendanceLongitude");
  const values = {
    name: readText("name"),
    code: readText("code").toUpperCase(),
    location: readText("location") || branchPinLabel,
    contactNumber: readText("contactNumber"),
    description: readText("description") || null,
    attendanceLatitude: latitude ? Number(latitude) : null,
    attendanceLongitude: longitude ? Number(longitude) : null,
  };
  const fieldErrors: BranchFormState["fieldErrors"] = {};
  if (!values.name) fieldErrors.name = "Enter a branch name.";
  if (!values.code) fieldErrors.code = "Enter a branch code.";
  if (!values.contactNumber) fieldErrors.contactNumber = "Enter a contact number.";
  if (
    (branchId === null || latitude || longitude) &&
    (!latitude || !longitude || !validCoordinates(Number(latitude), Number(longitude)))
  ) {
    fieldErrors.attendanceCoordinates = "Use your current location or choose the shop on the map.";
  }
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
  revalidatePath("/attendance");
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
  revalidatePath("/attendance");
  redirect("/branches");
}
