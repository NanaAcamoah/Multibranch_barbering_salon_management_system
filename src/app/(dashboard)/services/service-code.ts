export function serviceCodeBase(category: string, name: string) {
  if (!category.trim() || !name.trim()) return "";

  const group = category.trim().normalize().toUpperCase();
  const prefix = group === "GENERAL" ? "" : (group.match(/[\p{L}\p{N}]/u)?.[0] ?? "");
  const words = name.normalize().match(/[\p{L}\p{N}]+/gu) ?? [];
  const initials = words
    .map((word) => (word.toUpperCase() === "CUT" ? "H" : word.match(/^./u)?.[0]))
    .join("")
    .toUpperCase();
  return prefix + (initials || "S");
}

export function availableServiceCode(base: string, taken: ReadonlySet<string>) {
  let code = base;
  for (let suffix = 2; taken.has(code); suffix++) code = base + suffix;
  return code;
}
