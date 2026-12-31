"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  outsideShopError,
  reviewAttendance,
  submitAttendance,
  saveTimeOff,
} from "@/server/services/attendance";

export type AttendanceState = { error?: string; success?: string; preview?: string };

export async function timeOffAction(
  _previous: AttendanceState,
  data: FormData,
): Promise<AttendanceState> {
  const result = await saveTimeOff(data);
  if (result.success) {
    for (const path of [
      "/attendance",
      "/pos",
      "/dashboard",
      "/payroll",
      "/earnings",
      "/performance",
    ])
      revalidatePath(path);
    if (data.has("editId")) {
      const view = data.get("returnView") === "pending" ? "pending" : "leave";
      redirect("/attendance?view=" + view + "&saved=edit");
    }
  }
  return result;
}

export async function clockIn(
  latitude: number,
  longitude: number,
): Promise<AttendanceState & { retryLocation?: boolean }> {
  if (typeof latitude !== "number" || typeof longitude !== "number") {
    return { error: "Couldn’t determine your location. Move closer to the shop and try again." };
  }
  const error = await submitAttendance({
    kind: "clock-in",
    latitude,
    longitude,
  });
  if (error === outsideShopError) return { error, retryLocation: true };
  if (error) return { error };
  revalidatePath("/attendance");
  revalidatePath("/dashboard");
  revalidatePath("/earnings");
  revalidatePath("/performance");
  revalidatePath("/pos");
  return { success: "You have successfully clocked in." };
}

export async function requestCorrection(
  _previous: AttendanceState,
  data: FormData,
): Promise<AttendanceState> {
  const branchId = data.get("branchId");
  const arrivedAt = data.get("arrivedAt");
  const reason = data.get("reason");
  if (typeof branchId !== "string" || typeof arrivedAt !== "string" || typeof reason !== "string") {
    return { error: "Enter a branch, arrival time, and reason." };
  }
  const error = await submitAttendance({ kind: "request", branchId, arrivedAt, reason });
  if (error) return { error };
  revalidatePath("/attendance");
  return { success: "Your correction request was sent for review." };
}

export async function reviewCorrection(
  id: string,
  _previous: AttendanceState,
  data: FormData,
): Promise<AttendanceState> {
  const decision = data.get("decision");
  if (typeof id !== "string" || (decision !== "APPROVED" && decision !== "REJECTED")) {
    return { error: "Choose a review decision." };
  }
  const error = await reviewAttendance(id, decision);
  if (error) return { error };
  revalidatePath("/attendance");
  revalidatePath("/dashboard");
  revalidatePath("/performance");
  revalidatePath("/pos");
  if (decision === "APPROVED") revalidatePath("/earnings");
  return {};
}
