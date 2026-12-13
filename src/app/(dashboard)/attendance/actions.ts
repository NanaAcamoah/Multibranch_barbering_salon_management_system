"use server";

import { revalidatePath } from "next/cache";
import { reviewAttendance, submitAttendance } from "@/server/services/attendance";

export type AttendanceState = { error?: string; success?: string };

export async function clockIn(
  branchId: string,
  latitude: number,
  longitude: number,
  accuracy: number,
): Promise<AttendanceState> {
  if (
    typeof branchId !== "string" ||
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    typeof accuracy !== "number"
  ) {
    return { error: "Location was unavailable. Try again." };
  }
  const error = await submitAttendance({
    kind: "clock-in",
    branchId,
    latitude,
    longitude,
    accuracy,
  });
  if (error) return { error };
  revalidatePath("/attendance");
  return { success: "Your arrival was recorded." };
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
  return {};
}
