"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireSuperAdmin } from "@/server/auth/require-active-user";
import { branchPinLabel, getBranchContext, saveBranch } from "@/server/services/branches";

export async function switchBranch(id: string) {
  const { options, owner, role, cookieName } = await getBranchContext();
  if (
    role === "CASHIER" ||
    (!(owner && id === "all") && !options.some((branch) => branch.id === id))
  ) {
    return "This branch is unavailable. Refresh and choose another branch.";
  }
  const store = await cookies();
  store.set(cookieName, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
}

export type BranchFormState = {
  error?: string;
  fieldErrors?: Partial<
    Record<"name" | "code" | "contactNumber" | "attendanceCoordinates", string>
  >;
};

function validCoordinates(latitude: number, longitude: number) {
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}

function locationName(place: Record<string, unknown>) {
  function text(field: string) {
    const value = place[field];
    return typeof value === "string" ? value.trim() : "";
  }

  // An amenity can be a different business or landmark some distance from the shop.
  if (text("result_type") === "amenity") return null;
  const street = text("street");
  if (street && text("formatted")) return text("formatted");
  const area = text("neighbourhood") || text("suburb") || text("district");
  const town = text("village") || text("town") || text("city");
  if (street || area || town) {
    const parts = [street, area, town, text("state"), text("country")].filter(Boolean);
    return [...new Set(parts)].join(", ");
  }

  return null;
}

type AddressLookup = { address: string; error?: never } | { address?: never; error: string };

export async function lookupBranchAddress(
  latitude: number,
  longitude: number,
): Promise<AddressLookup> {
  await requireSuperAdmin();
  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();
  if (!apiKey || apiKey.startsWith("encrypted:")) {
    return { error: "Automatic location names aren’t set up on this server." };
  }
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !validCoordinates(latitude, longitude)
  ) {
    return { error: "The shop coordinates are invalid." };
  }

  const url = new URL("https://api.geoapify.com/v1/geocode/reverse");
  url.search = new URLSearchParams({
    lat: String(latitude),
    lon: String(longitude),
    format: "geojson",
    limit: "5",
    apiKey,
  }).toString();

  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(6_000) });
    if (response.status === 401 || response.status === 403) {
      return { error: "Geoapify denied access. Check the server’s API key." };
    }
    if (response.status === 429)
      return { error: "Location lookup limit reached. Try again later." };
    if (!response.ok) return { error: "Location lookup is unavailable. Try again later." };
    const result: { features?: { properties?: Record<string, unknown> }[] } = await response.json();
    // Geoapify can return a farther result before a nearby town.
    let nearest: { address: string; distance: number } | undefined;
    for (const { properties } of result.features ?? []) {
      if (!properties) continue;
      const address = locationName(properties);
      if (!address) continue;
      const distance = typeof properties.distance === "number" ? properties.distance : Infinity;
      if (!nearest || distance < nearest.distance) nearest = { address, distance };
    }
    return nearest
      ? { address: nearest.address }
      : { error: "No nearby street or town was found." };
  } catch {
    return { error: "Couldn’t reach the location service. Try again." };
  }
}

export async function saveBranchDetails(
  branchId: string | null,
  _previousState: BranchFormState,
  data: FormData,
): Promise<BranchFormState> {
  await requireSuperAdmin();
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
  await requireSuperAdmin();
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
