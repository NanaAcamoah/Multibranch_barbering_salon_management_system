import {
  decimalText,
  frequencies,
  field,
  hundredths,
  validDay,
  type Frequency,
} from "../workers/compensation";

export const repaymentPlans = {
  FULL: "In full",
  EQUAL: "Equal instalments",
  CUSTOM: "Fixed amount per instalment",
} as const;
export type AdvanceSchedule = {
  amount: number;
  start: string;
  plan: keyof typeof repaymentPlans;
  frequency: Frequency;
  instalments: number | null;
  custom: number | null;
};

export function repaymentLabel(a: AdvanceSchedule) {
  if (a.plan === "FULL") return "Full repayment";
  const frequency = frequencies[a.frequency].toLowerCase();
  if (a.plan === "CUSTOM")
    return "GHS " + decimalText(a.custom) + " " + frequency + " until repaid";
  const count = a.instalments!;
  const amount = Math.floor(a.amount / count);
  const extra = a.amount % count;
  return (
    count +
    " " +
    frequency +
    " instalments of GHS " +
    decimalText(amount) +
    (extra ? " (one extra pesewa on the first " + extra + ")" : "")
  );
}

export function readPayrollEntry(data: FormData, kind: "bonus" | "advance", today: string) {
  const date = field(data, "date");
  const amount = hundredths(field(data, "amount"), Number.MAX_SAFE_INTEGER);
  const workerId = field(data, "workerId");
  if (!workerId) return "Select a staff member.";
  if (!amount) return "Enter a positive GHS amount with up to two decimal places.";
  if (!validDay(date) || date > today) return "Choose an entry date up to today.";
  if (kind === "bonus") {
    const reason = field(data, "reason");
    if (!reason || reason.length > 500)
      return "Give a reason for the bonus in up to 500 characters.";
    return { kind, workerId, date, amount, reason };
  }
  const start = field(data, "start");
  if (!validDay(start) || start < date) return "Repayments must start on or after the issue date.";
  const plan = field(data, "plan");
  if (plan !== "FULL" && plan !== "EQUAL" && plan !== "CUSTOM") return "Choose a repayment plan.";
  const frequency = plan === "FULL" ? "DAILY" : field(data, "frequency");
  if (frequency !== "DAILY" && frequency !== "WEEKLY" && frequency !== "MONTHLY")
    return "Choose a repayment frequency.";
  let instalments = null,
    custom = null;
  if (plan === "EQUAL") {
    const count = field(data, "instalments");
    instalments = Number(count);
    if (!/^\d+$/.test(count) || instalments < 2 || instalments > Math.min(amount, 2147483647))
      return "Choose at least two instalments, each worth at least one pesewa.";
  }
  if (plan === "CUSTOM") {
    custom = hundredths(field(data, "custom"), amount);
    if (!custom) return "Enter a positive instalment no larger than the advance.";
  }
  return { kind, workerId, date, amount, start, plan, frequency, instalments, custom } as const;
}
