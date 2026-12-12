export const workerAccessCodeAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const workerAccessCodeLength = 12;

const shortCodePattern = new RegExp(`^[${workerAccessCodeAlphabet}]{${workerAccessCodeLength}}$`);

export function normalizeWorkerAccessCode(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || value.length > 64) return;
  const code = value.replace(/[\s-]/g, "").toUpperCase();
  if (shortCodePattern.test(code) || /^[0-9A-F]{32}$/.test(code)) return code;
}
