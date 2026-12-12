export function formatWorkerId(workerNumber: number) {
  return `EG-${String(workerNumber).padStart(4, "0")}`;
}

export function normalizeWorkerId(value: FormDataEntryValue | null) {
  const workerId = typeof value === "string" ? value.trim().toUpperCase() : "";
  return /^EG-(?!0000)\d{4}$/.test(workerId) ? workerId : undefined;
}
