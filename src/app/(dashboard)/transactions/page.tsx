import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { listTransactions } from "@/server/services/transactions";
import { formatPesewas } from "../dashboard/sales-report";
import { decimalText } from "../workers/compensation";
import {
  historyFilters,
  historyUrl,
  money,
  paymentLabel,
  SaleStatus,
  serviceDate,
  type SearchParams,
} from "./transaction-display";

function Filter({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value?: string;
  options: { id: string; name: string }[];
}) {
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Select name={name} defaultValue={value ?? "all"}>
        <SelectTrigger id={name} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

async function History({ searchParams }: { searchParams: SearchParams }) {
  const { rows, role, providers, locations, invalidDates, page, hasNext, filters } =
    await listTransactions(historyFilters(await searchParams));
  const personal = role === "BARBER";
  const scope = {
    SUPER_ADMIN: "Sales across all branches",
    MANAGER: "Sales at your assigned branches",
    CASHIER: "Today’s sales at your current branch",
    BARBER: "Your services across all branches",
  };
  return (
    <>
      <p className="text-muted-foreground text-sm">{scope[role]} · Ghana time</p>
      <Form
        key={historyUrl(filters)}
        action="/transactions"
        scroll={false}
        className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {!personal ? (
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="search">Search</Label>
            <Input
              id="search"
              name="search"
              type="search"
              autoComplete="off"
              maxLength={100}
              placeholder="Reference, branch or barber…"
              defaultValue={filters.search}
            />
          </div>
        ) : null}
        {role !== "CASHIER" ? (
          <>
            <div className="grid gap-2">
              <Label htmlFor="from">{personal ? "Date" : "From"}</Label>
              <Input id="from" name="from" type="date" defaultValue={filters.from} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="to">{personal ? "To (optional)" : "To"}</Label>
              <Input id="to" name="to" type="date" defaultValue={filters.to} />
            </div>
            {!personal ? (
              <Filter
                name="branch"
                label="Branch"
                value={filters.branch}
                options={locations.map((location) => ({
                  id: location.id,
                  name: location.name + " (" + location.code + ")",
                }))}
              />
            ) : null}
          </>
        ) : null}
        {!personal ? (
          <>
            <Filter name="barber" label="Barber" value={filters.barber} options={providers} />
            <Filter
              name="status"
              label="Status"
              value={filters.status}
              options={[
                { id: "APPROVED", name: "Approved" },
                { id: "VOIDED", name: "Voided" },
              ]}
            />
          </>
        ) : null}
        <div className="flex gap-2">
          <Button type="submit" className="min-h-11 sm:min-h-8">
            {personal ? "Show transactions" : "Apply filters"}
          </Button>
          <Button asChild variant="outline" className="min-h-11 sm:min-h-8">
            <Link href="/transactions">Reset</Link>
          </Button>
        </div>
      </Form>
      {invalidDates ? (
        <p role="alert" className="text-destructive text-sm">
          Enter valid dates with the start on or before the end.
        </p>
      ) : rows.length ? (
        <ul className="divide-border border-border bg-card divide-y rounded-lg border">
          {rows.map((row) => (
            <li key={row.id}>
              <Link
                href={historyUrl(filters, row.id)}
                className="hover:bg-muted focus-visible:ring-ring grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 p-4 text-sm focus-visible:ring-2 md:grid-cols-[1fr_1fr_auto_auto] md:gap-6"
              >
                <div className="min-w-0">
                  <span className="text-primary font-semibold">{row.reference}</span>
                  <p className="text-muted-foreground mt-1 text-xs">
                    {serviceDate(row.serviceTime)}
                  </p>
                </div>
                <div className="col-start-1 min-w-0 wrap-anywhere md:col-start-auto">
                  <p className="font-medium">{row.barber}</p>
                  <p className="text-muted-foreground">{row.branch}</p>
                </div>
                <div className="col-start-2 row-start-2 justify-self-end md:col-start-auto md:row-start-auto">
                  <SaleStatus status={row.status} />
                </div>
                <span className="col-start-2 row-start-1 text-right font-medium tabular-nums md:col-start-auto md:row-start-auto md:min-w-32">
                  {money(row.totalPesewas)}
                  <span className="text-muted-foreground block text-xs font-normal">
                    <span className="sr-only">Payment method </span>
                    {paymentLabel(row.paymentMethod)}
                  </span>
                  {row.commission ? (
                    <span className="text-muted-foreground mt-1 block text-xs font-normal">
                      {decimalText(row.commission.rateBps)}% commission ·{" "}
                      {formatPesewas(row.commission.amountPesewas)}
                    </span>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p role="status" className="text-muted-foreground text-sm">
          {Object.keys(filters).length
            ? "No transactions match these filters."
            : "No transactions to show yet."}
        </p>
      )}
      {page > 1 || hasNext ? (
        <nav aria-label="Transaction pages" className="flex items-center gap-4 text-sm">
          {page > 1 ? (
            <Button asChild variant="outline">
              <Link href={historyUrl({ ...filters, page: String(page - 1) })}>Previous</Link>
            </Button>
          ) : null}
          Page {page}
          {hasNext ? (
            <Button asChild variant="outline">
              <Link href={historyUrl({ ...filters, page: String(page + 1) })}>Next</Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

export default function TransactionsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <PageHeader title="Transactions" />
      <Suspense
        fallback={
          <p role="status" className="text-muted-foreground text-sm">
            Loading transactions…
          </p>
        }
      >
        <History searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
