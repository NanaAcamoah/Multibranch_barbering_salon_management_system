export const frequencies = { DAILY: "Daily", WEEKLY: "Weekly", MONTHLY: "Monthly" } as const;
export type Frequency = keyof typeof frequencies;
export const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export type PaySettings = {
  commissionBps: number | null;
  commissionFrequency: Frequency;
  salaryFrequency: Frequency;
  recoveryBps: number;
  weeklyPayday: number;
  monthlyPayday: number;
};

export const initialSettings: PaySettings = {
  commissionBps: null,
  commissionFrequency: "WEEKLY",
  salaryFrequency: "MONTHLY",
  recoveryBps: 10000,
  weeklyPayday: 1,
  monthlyPayday: 0,
};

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
  return parts.join(" + ");
}

export type Agreement = PaySettings & {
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

export function readSettings(data: FormData): PaySettings | string {
  const commission = field(data, "commissionRate");
  const commissionBps = hundredths(commission);
  const recoveryBps = hundredths(field(data, "recovery"));
  const commissionFrequency = field(data, "commissionFrequency");
  const salaryFrequency = field(data, "salaryFrequency");
  const weekly = field(data, "weeklyPayday");
  const monthly = field(data, "monthlyPayday");
  if (commission && commissionBps === null)
    return "Enter a commission from 0 to 100% with up to two decimal places.";
  if (recoveryBps === null)
    return "Enter a recovery limit from 0 to 100% with up to two decimal places.";
  if (
    !Object.hasOwn(frequencies, commissionFrequency) ||
    !Object.hasOwn(frequencies, salaryFrequency)
  )
    return "Choose a payment frequency.";
  if (!/^[1-7]$/.test(weekly) || !/^(?:[0-9]|[12][0-9]|3[01])$/.test(monthly))
    return "Check the weekly and monthly paydays.";
  return {
    commissionBps,
    recoveryBps,
    commissionFrequency: commissionFrequency as Frequency,
    salaryFrequency: salaryFrequency as Frequency,
    weeklyPayday: Number(weekly),
    monthlyPayday: Number(monthly),
  };
}

export function readAgreement(data: FormData, provider: boolean): Agreement | string | undefined {
  const kind = field(data, "compensation");
  if (!kind || kind === "keep") return;
  if (!["salary", "commission", "hybrid"].includes(kind)) return "Choose a compensation type.";
  const settings = readSettings(data);
  if (typeof settings === "string") return settings;
  const salaryPesewas = hundredths(field(data, "salary"), Number.MAX_SAFE_INTEGER);
  if (kind !== "commission" && !salaryPesewas)
    return "Enter a positive salary in GHS with up to two decimal places.";
  if (kind !== "salary" && !provider)
    return "Only staff who provide barber services can receive commission.";
  if (kind !== "salary" && settings.commissionBps === null)
    return "Enter a commission rate, including 0% if applicable.";
  const effectiveDate = field(data, "effectiveDate");
  if (!validDay(effectiveDate)) return "Enter a valid compensation start date.";
  const version = field(data, "agreementVersion");
  const reason = field(data, "compensationReason") || null;
  if ((version && !reason) || (reason && reason.length > 500))
    return "Explain the change in up to 500 characters.";
  const shares: Record<string, number> = {};
  if (kind !== "commission" && field(data, "customShares") === "on") {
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
    commissionBps: kind === "salary" ? null : settings.commissionBps,
    salaryPesewas: kind === "commission" ? null : salaryPesewas,
    shares,
    effectiveDate,
    reason,
    version,
  };
}

export function readRateChange(data: FormData) {
  const commissionBps = hundredths(field(data, "commissionRate"));
  const reason = field(data, "compensationReason");
  const effectiveDate = field(data, "effectiveDate");
  if (commissionBps === null)
    return "Enter a commission from 0 to 100% with up to two decimal places.";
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
  return { commissionBps, reason, effectiveDate, workers };
}

export function settingsLabel(settings: PaySettings) {
  return [
    settings.commissionBps === null
      ? "No suggested rate"
      : decimalText(settings.commissionBps) + "% commission",
    "Commission paid " + frequencies[settings.commissionFrequency].toLowerCase(),
    "Salary paid " + frequencies[settings.salaryFrequency].toLowerCase(),
    decimalText(settings.recoveryBps) + "% maximum recovery",
    weekdays[settings.weeklyPayday - 1],
    settings.monthlyPayday ? "Day " + settings.monthlyPayday : "Last day of month",
  ].join(" · ");
}
