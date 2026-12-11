export function formatWorkerId(workerNumber: number) {
  return `EG-${String(workerNumber).padStart(4, "0")}`;
}
