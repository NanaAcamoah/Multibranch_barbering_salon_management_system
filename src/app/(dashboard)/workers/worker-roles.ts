import type { WorkerRole } from "@/server/services/workers";

export const workerRoleLabels = {
  MANAGER: "Branch Manager",
  BARBER: "Barber",
  CASHIER: "Cashier",
} satisfies Record<WorkerRole, string>;

export function isWorkerRole(value: unknown): value is WorkerRole {
  return typeof value === "string" && Object.hasOwn(workerRoleLabels, value);
}
