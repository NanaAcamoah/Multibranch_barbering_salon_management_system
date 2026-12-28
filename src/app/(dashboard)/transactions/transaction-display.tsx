import { Badge } from "@/components/ui/badge";
import type { SaleInput } from "@/server/services/pos";
import type { TransactionFilters } from "@/server/services/transactions";

export function paymentLabel(method: SaleInput["paymentMethod"] | null) {
  if (method === "CASH") return "Cash";
  if (method === "MOBILE_MONEY") return "Mobile Money";
  return "Not recorded";
}

const currency = new Intl.NumberFormat("en-GH", {
  style: "currency",
  currency: "GHS",
  currencyDisplay: "code",
});
export function money(pesewas: number) {
  return currency.format(pesewas / 100);
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export function historyFilters(params: Awaited<SearchParams>) {
  const filters: TransactionFilters = {};
  for (const key of ["search", "branch", "barber", "from", "to", "status", "page"] as const) {
    const value = params[key];
    if (typeof value === "string" && value && (value !== "all" || key === "search"))
      filters[key] = value.slice(0, 100);
  }
  return filters;
}

export function historyUrl(filters: TransactionFilters, id?: string) {
  const query = new URLSearchParams(filters).toString();
  return "/transactions" + (id ? "/" + id : "") + (query ? "?" + query : "");
}

export function SaleStatus({ status }: { status: "VOIDED" | "APPROVED" }) {
  const approved = status === "APPROVED";
  return (
    <Badge
      variant="secondary"
      className={
        approved
          ? "bg-status-success-bg text-status-success-fg"
          : "bg-status-danger-bg text-status-danger-fg"
      }
    >
      {approved ? "Approved" : "Voided"}
    </Badge>
  );
}

const time = new Intl.DateTimeFormat("en-GH", {
  timeZone: "Africa/Accra",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
export function serviceDate(date: Date) {
  return time.format(date);
}
