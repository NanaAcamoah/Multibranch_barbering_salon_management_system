import type { PayslipData } from "@/server/services/payroll";
import { decimalText } from "../workers/compensation";

export function money(value: bigint) {
  const n = value < 0 ? -value : value;
  return (
    (value < 0 ? "-" : "") +
    "GHS " +
    (n / BigInt(100)).toLocaleString("en-US") +
    "." +
    String(n % BigInt(100)).padStart(2, "0")
  );
}

export function statementLines(s: PayslipData) {
  const lines: { label: string; value: string; strong: boolean }[] = [];
  function line(label: string, value: string | bigint = "", strong = false) {
    lines.push({ label, value: typeof value === "string" ? value : money(value), strong });
  }
  line(s.name, s.staffId, true);
  line("Payday " + s.payday, (s.early ? "Early approval " : "Approval ") + s.revision);
  for (const term of s.terms) line(term);
  line("Recovery limit", decimalText(s.statement.recoveryBps) + "%");
  line("Commissionable revenue", s.revenue);
  line("Earnings", "", true);
  for (const e of s.statement.earnings) {
    const dates = e.start === e.last ? e.start : e.start + " to " + e.last;
    line((e.opening ? "Opening " : "") + e.component + " · " + dates, BigInt(e.gross));
    if (e.opening || e.component === "Bonus") for (const src of e.sources) line(src.label);
    if (!e.opening && (e.component === "Commission" || e.component === "Leave pay"))
      for (const src of e.sources) line(src.date + " · " + src.label, BigInt(src.amount));
  }
  for (const a of s.statement.adjustments ?? [])
    line("Adjustment for " + a.payday, BigInt(a.amount));
  line("Gross earnings", s.gross, true);
  if (s.statement.recoveries.length) line("Recoveries", "", true);
  for (const r of s.statement.recoveries) line(r.date + " · " + r.reason, BigInt(r.amount));
  line("Total recovered", s.recovered, true);
  line("Net earnings", s.net, true);
  line("Paid for this payday", s.paid);
  line("Outstanding", s.outstanding, true);
  if (s.paid > s.net) line("Paid above this revision", s.paid - s.net);
  line("Payment status", s.status);
  return lines;
}
