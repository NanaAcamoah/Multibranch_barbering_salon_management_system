"use server";

import { revalidatePath } from "next/cache";
import { reviewAttendance, submitAttendance, submitDeparture } from "@/server/services/attendance";

export type AttendanceState = { error?: string; success?: string };

export async function clockIn(latitude: number, longitude: number): Promise<AttendanceState> {
  if (typeof latitude !== "number" || typeof longitude !== "number") {
    return { error: "Couldn’t determine your location. Move closer to the shop and try again." };
  }
  const error = await submitAttendance({
    kind: "clock-in",
    latitude,
    longitude,
  });
  if (error) return { error };
  revalidatePath("/attendance");
  revalidatePath("/dashboard");
  revalidatePath("/earnings");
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

export async function clockOut(
  id: string,
  latitude: number,
  longitude: number,
): Promise<AttendanceState> {
  if (typeof id !== "string" || typeof latitude !== "number" || typeof longitude !== "number") {
    return { error: "Couldn’t determine your location. Move closer to the shop and try again." };
  }
  const error = await submitDeparture(id, { kind: "clock-out", latitude, longitude });
  if (error) return { error };
  revalidatePath("/attendance");
  revalidatePath("/dashboard");
  revalidatePath("/performance");
  return { success: "Your departure was recorded." };
}

export async function requestDepartureCorrection(
  id: string,
  _previous: AttendanceState,
  data: FormData,
): Promise<AttendanceState> {
  const time = data.get("time");
  const reason = data.get("reason");
  if (typeof id !== "string" || typeof time !== "string" || typeof reason !== "string") {
    return { error: "Enter a departure time and reason." };
  }
  const error = await submitDeparture(id, { kind: "request", time, reason });
  if (error) return { error };
  revalidatePath("/attendance");
  return { success: "Your clock-out request was sent for review." };
}

export async function reviewCorrection(
  id: string,
  departureRequestId: string | undefined,
  _previous: AttendanceState,
  data: FormData,
): Promise<AttendanceState> {
  const decision = data.get("decision");
  if (
    typeof id !== "string" ||
    (departureRequestId !== undefined && typeof departureRequestId !== "string") ||
    (decision !== "APPROVED" && decision !== "REJECTED")
  ) {
    return { error: "Choose a review decision." };
  }
  const error = await reviewAttendance(id, decision, departureRequestId);
  if (error) return { error };
  revalidatePath("/attendance");
  revalidatePath("/dashboard");
  revalidatePath("/performance");
  if (!departureRequestId && decision === "APPROVED") revalidatePath("/earnings");
  return {};
}
