export const frequencies = { DAILY: "Daily", WEEKLY: "Weekly", MONTHLY: "Monthly" } as const;
export type Frequency = keyof typeof frequencies;
export const monthlySchedule = {
  commissionFrequency: "MONTHLY",
  salaryFrequency: "MONTHLY",
  weeklyPayday: 1, // Required by the schema for historical weekly agreements.
  monthlyPayday: 0,
} as const;

export type PaySettings = {
  commissionBps: number | null;
  commissionFrequency: Frequency;
  salaryFrequency: Frequency;
  recoveryBps: number;
  weeklyPayday: number;
  monthlyPayday: number;
};

export const standardLevelNames = {
  PROBATIONARY: "Probationary",
  ENTRY: "Entry Level",
  MIDDLE: "Middle Level",
  BRANCH_MANAGER: "Branch Manager",
} as const;
export const levelNames = { ...standardLevelNames, LOCUM: "Locum Barber" } as const;
export type Level = keyof typeof levelNames;
export type LeaveRates = { entryLeave: number; middleLeave: number; managerLeave: number };
export type PayrollDefaults = PaySettings &
  LeaveRates & {
    entryBps: number;
    middleBps: number;
    managerBps: number;
    probationPesewas: number;
  };

export const initialSettings: PayrollDefaults = {
  entryLeave: 8000,
  middleLeave: 10000,
  managerLeave: 12000,
  entryBps: 3000,
  middleBps: 3300,
  managerBps: 3500,
  probationPesewas: 200000,
  commissionBps: null,
  ...monthlySchedule,
  recoveryBps: 10000,
};

export function isStandardLevel(value: string): value is keyof typeof standardLevelNames {
  return Object.hasOwn(standardLevelNames, value);
}

export function dailyLeavePay(level: Level | null, rates: LeaveRates, locumLeave: number | null) {
  if (level === "LOCUM") return locumLeave ?? 0;
  if (level === "ENTRY") return rates.entryLeave;
  if (level === "MIDDLE") return rates.middleLeave;
  if (level === "BRANCH_MANAGER") return rates.managerLeave;
  return 0;
}

export function levelValue(level: keyof typeof standardLevelNames, settings: PayrollDefaults) {
  return {
    PROBATIONARY: settings.probationPesewas,
    ENTRY: settings.entryBps,
    MIDDLE: settings.middleBps,
    BRANCH_MANAGER: settings.managerBps,
  }[level];
}

export function levelLabel(level: keyof typeof standardLevelNames, settings: PayrollDefaults) {
  const value = decimalText(levelValue(level, settings));
  return level === "PROBATIONARY"
    ? "GHS " + value + " monthly · No commission"
    : value + "% commission on personal services";
}

export function decimalText(value: number | null) {
  if (value === null) return "";
  const fraction = value % 100;
  return (
    String(Math.floor(value / 100)) + (fraction ? "." + String(fraction).padStart(2, "0") : "")
  );
}

export function hundredths(value: string, maximum = 10000) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const amount = Number(whole + fraction.padEnd(2, "0"));
  return Number.isSafeInteger(amount) && amount <= maximum ? amount : null;
}

export function validDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith("0000")) return false;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

export function payLabel(
  terms: Pick<PaySettings, "commissionBps" | "commissionFrequency" | "salaryFrequency"> & {
    salaryPesewas: number | null;
    level?: Level | null;
    locumLeave?: number | null;
  },
) {
  const parts = [];
  if (terms.salaryPesewas !== null)
    parts.push(
      "GHS " +
        decimalText(terms.salaryPesewas) +
        " " +
        frequencies[terms.salaryFrequency].toLowerCase(),
    );
  if (terms.commissionBps !== null)
    parts.push(
      decimalText(terms.commissionBps) +
        "% commission " +
        frequencies[terms.commissionFrequency].toLowerCase(),
    );
  const leave = terms.locumLeave
    ? " · GHS " + decimalText(terms.locumLeave) + " per leave day"
    : "";
  return (terms.level ? levelNames[terms.level] + " · " : "") + parts.join(" + ") + leave;
}

export type Agreement = PaySettings & {
  level: Level | null;
  locumLeave: number | null;
  salaryPesewas: number | null;
  shares: Record<string, number>;
  effectiveDate: string;
  reason: string | null;
  version: string;
};

export function field(data: FormData, key: string) {
  const value = data.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export const openingKinds = {
  SALARY: "Unpaid salary",
  COMMISSION: "Unpaid commission",
  PRIOR: "Outstanding deductions",
  OVERPAYMENT: "Overpayment",
  ADVANCE: "Outstanding advance",
} as const;

export function readOpeningBalance(data: FormData, firstAgreement: string, today: string) {
  const kind = field(data, "openingKind");
  const through = field(data, "through");
  const reason = field(data, "reason").trim();
  const amount = hundredths(field(data, "amount"), Number.MAX_SAFE_INTEGER);
  if (!Object.hasOwn(openingKinds, kind)) return "Choose a balance type.";
  if (!validDay(through) || through > today) return "Choose a valid date through today.";
  if (!validDay(firstAgreement) || through >= firstAgreement)
    return "Opening balances must end before the first compensation agreement.";
  if (!amount) return "Enter a positive amount in GHS with up to two decimal places.";
  if (!reason || reason.length > 500) return "Explain the opening balance in up to 500 characters.";
  return { kind: kind as keyof typeof openingKinds, through, amount, reason };
}

function readSchedule(data: FormData): PaySettings | string {
  const recoveryBps = hundredths(field(data, "recovery"));
  if (recoveryBps === null)
    return "Enter a recovery limit from 0 to 100% with up to two decimal places.";
  return { ...monthlySchedule, commissionBps: null, recoveryBps };
}

export function readSettings(data: FormData): PayrollDefaults | string {
  const schedule = readSchedule(data);
  if (typeof schedule === "string") return schedule;
  const entryBps = hundredths(field(data, "entryRate"));
  const middleBps = hundredths(field(data, "middleRate"));
  const managerBps = hundredths(field(data, "managerRate"));
  const probationPesewas = hundredths(field(data, "probationSalary"), Number.MAX_SAFE_INTEGER);
  if (entryBps === null || middleBps === null || managerBps === null)
    return "Enter each commission from 0 to 100% with up to two decimal places.";
  if (!probationPesewas) return "Enter a positive monthly probationary salary in GHS.";
  const entryLeave = hundredths(field(data, "entryLeave"), 2147483647);
  const middleLeave = hundredths(field(data, "middleLeave"), 2147483647);
  const managerLeave = hundredths(field(data, "managerLeave"), 2147483647);
  if (!entryLeave || !middleLeave || !managerLeave)
    return "Enter positive daily leave rates in GHS with up to two decimal places.";
  return {
    ...schedule,
    entryBps,
    middleBps,
    managerBps,
    probationPesewas,
    entryLeave,
    middleLeave,
    managerLeave,
  };
}

export function readAgreement(data: FormData, provider: boolean): Agreement | string | undefined {
  const kind = field(data, "compensation");
  if (!kind || kind === "keep") return;
  const level = kind === "LOCUM" || isStandardLevel(kind) ? kind : null;
  if (provider ? !level : kind !== "salary") return "Choose compensation for this role.";
  if (level === "BRANCH_MANAGER" && field(data, "role") !== "MANAGER")
    return "The Branch Manager level requires a manager who provides barber services.";
  const locum = level === "LOCUM";
  const payment = field(data, "locumPayment");
  if (locum && field(data, "role") !== "BARBER") return "Locum Barber requires the Barber role.";
  if (locum && payment !== "commission" && payment !== "salary")
    return "Choose commission or fixed monthly salary.";
  const settings = readSchedule(data);
  if (typeof settings === "string") return settings;
  const salary = !level || level === "PROBATIONARY" || (locum && payment === "salary");
  const locumLeave = locum && !salary ? hundredths(field(data, "locumLeave"), 2147483647) : null;
  if (locum && !salary && !locumLeave)
    return "Enter a positive daily leave allowance in GHS with up to two decimal places.";
  const value = hundredths(
    field(data, locum && !salary ? "locumCommission" : !level || locum ? "salary" : "levelValue"),
    salary ? Number.MAX_SAFE_INTEGER : 10000,
  );
  if (salary && !value) return "Enter a positive salary in GHS with up to two decimal places.";
  if (locum && value === null)
    return "Enter a commission from 0 to 100% with up to two decimal places.";
  if (value === null) return "Review the selected staff level.";
  const effectiveDate = field(data, "effectiveDate");
  if (!validDay(effectiveDate)) return "Enter a valid compensation start date.";
  const version = field(data, "agreementVersion");
  const reason = field(data, "compensationReason") || null;
  if ((version && !reason) || (reason && reason.length > 500))
    return "Explain the change in up to 500 characters.";
  const shares: Record<string, number> = {};
  if (salary && field(data, "customShares") === "on") {
    let sum = 0;
    for (const [key, value] of data) {
      if (!key.startsWith("share-")) continue;
      const id = key.slice(6);
      const bps = typeof value === "string" ? hundredths(value.trim()) : null;
      if (!/^[0-9a-f-]{36}$/.test(id) || Object.hasOwn(shares, id) || bps === null)
        return "Enter one valid percentage per assigned branch.";
      shares[id] = bps;
      sum += bps;
    }
    if (sum !== 10000) return "Branch percentages must add up to 100%.";
  }
  return {
    ...settings,
    level,
    locumLeave,
    commissionBps: salary ? null : value,
    salaryPesewas: salary ? value : null,
    shares,
    effectiveDate,
    reason,
    version,
  };
}

export function readRateChange(data: FormData) {
  const level = field(data, "level");
  const reason = field(data, "compensationReason");
  const effectiveDate = field(data, "effectiveDate");
  if (!isStandardLevel(level)) return "Choose a standard staff level.";
  if (!reason || reason.length > 500) return "Explain the change in up to 500 characters.";
  if (!validDay(effectiveDate)) return "Choose a valid start date.";
  const workers = [];
  const seen = new Set<string>();
  for (const entry of data.getAll("worker")) {
    const [id, version, ...extra] = String(entry).split(":");
    const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
    if (
      extra.length ||
      version === undefined ||
      !uuid.test(id) ||
      (version && !uuid.test(version)) ||
      seen.has(id)
    )
      return "Refresh the staff list and select each person once.";
    workers.push({ id, version });
    seen.add(id);
  }
  if (!workers.length) return "Select at least one staff member.";
  return { level, reason, effectiveDate, workers };
}

export function settingsLabel(settings: PayrollDefaults) {
  return [
    "Probationary GHS " + decimalText(settings.probationPesewas) + " monthly",
    "Entry Level " + decimalText(settings.entryBps) + "%",
    "Middle Level " + decimalText(settings.middleBps) + "%",
    "Branch Manager " + decimalText(settings.managerBps) + "%",
    "Daily leave in GHS · Entry " +
      decimalText(settings.entryLeave) +
      ", Middle " +
      decimalText(settings.middleLeave) +
      ", Manager " +
      decimalText(settings.managerLeave),
    "Monthly pay on the last day of each month",
    decimalText(settings.recoveryBps) + "% maximum recovery",
  ].join(" · ");
}
