export function workerInitials(fullName: string) {
  return fullName
    .normalize()
    .split(/[\s-]+/)
    .map((part) => part.match(/\p{L}/u)?.[0])
    .join("")
    .toUpperCase();
}

export function formatWorkerId(initials: string, workerNumber: number) {
  return `EHS-${initials}-${String(workerNumber).padStart(2, "0")}`;
}

export function normalizeWorkerId(value: FormDataEntryValue | null) {
  const workerId = typeof value === "string" ? value.trim().normalize().toUpperCase() : "";
  if (/^EG-(?!0000)\d{4}$/.test(workerId)) return workerId;
  return /^EHS-\p{L}{1,120}-(?:0[1-9]|[1-9]\d{1,3})$/u.test(workerId) ? workerId : undefined;
}
