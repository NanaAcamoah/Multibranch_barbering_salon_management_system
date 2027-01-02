import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listAuditLogs } from "@/server/services/audit-logs";
import { formatPesewas, reportDate } from "../dashboard/sales-report";
import { Selector } from "../payroll/periods";
import { serviceDate, type SearchParams } from "../transactions/transaction-display";
import { decimalText } from "../workers/compensation";

type Event = Awaited<ReturnType<typeof listAuditLogs>>["rows"][number];

function display({ unit, value }: Event["before"][number]) {
  if (unit === "money") return formatPesewas(BigInt(value));
  if (unit === "percent") return decimalText(Number(value)) + "%";
  if (unit === "date") return reportDate(value);
  if (unit === "time") return serviceDate(new Date(value));
  return value;
}

function Changes({ title, fields }: { title: string; fields: Event["before"] }) {
  if (!fields.length) return null;
  return (
    <div className="min-w-0 space-y-2">
      <h2 className="font-medium">{title}</h2>
      <dl className="space-y-2">
        {fields.map((field) => (
          <div key={field.label} className="flex flex-wrap justify-between gap-x-3">
            <dt className="text-muted-foreground">{field.label}</dt>
            <dd className="tabular-nums">{display(field)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

async function History({ searchParams }: { searchParams: SearchParams }) {
  const { rows, filters, page, hasNext, actions, locations, invalidDates } = await listAuditLogs(
    await searchParams,
  );
  const href = (n: number) => "/audit-logs?" + new URLSearchParams({ ...filters, page: String(n) });
  return (
    <>
      <p className="text-muted-foreground text-sm">
        Administrative and financial changes across all branches · Ghana time
      </p>
      <Form
        key={href(page)}
        action="/audit-logs"
        scroll={false}
        className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="grid min-w-0 gap-2 sm:col-span-2">
          <Label htmlFor="search">Search audit logs</Label>
          <Input
            id="search"
            name="search"
            type="search"
            maxLength={100}
            autoComplete="off"
            placeholder="Staff, action, sale reference or record ID…"
            defaultValue={filters.search}
          />
        </div>
        <Selector name="action" label="Action" value={filters.action ?? ""} options={actions} />
        <Selector
          name="branch"
          label="Recorded branch"
          value={filters.branch ?? ""}
          options={{ none: "No single branch", ...locations }}
        />
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="from">From</Label>
          <Input name="from" id="from" type="date" defaultValue={filters.from} />
        </div>
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="to">To</Label>
          <Input name="to" id="to" type="date" defaultValue={filters.to} />
        </div>
        <Selector
          name="sort"
          label="Order"
          value={filters.sort ?? ""}
          allLabel="Newest first"
          options={{ oldest: "Oldest first" }}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="min-h-11">
            Apply filters
          </Button>
          <Button variant="outline" asChild className="min-h-11">
            <Link href="/audit-logs">Reset</Link>
          </Button>
        </div>
      </Form>
      {invalidDates ? (
        <p role="alert" className="text-destructive text-sm">
          Enter valid dates with the start on or before the end.
        </p>
      ) : rows.length ? (
        <ul
          aria-label="Audit history"
          className="bg-card divide-border border-border divide-y rounded-lg border"
        >
          {rows.map((row) => (
            <li key={row.id} className="p-4 text-sm wrap-anywhere">
              <details>
                <summary className="focus-visible:ring-ring hover:text-primary min-h-11 cursor-pointer rounded-md focus-visible:ring-2">
                  <span className="font-semibold">{row.action}</span>
                  {row.reference && <span className="font-medium"> · {row.reference}</span>}
                  {row.target && <span> · {row.target}</span>}
                  <span className="text-muted-foreground mt-1 flex flex-wrap justify-between gap-x-4 gap-y-1">
                    <span>
                      By {row.actor} · {row.branch ?? "No single branch"}
                    </span>
                    <time dateTime={row.createdAt.toISOString()} className="tabular-nums">
                      {serviceDate(row.createdAt)}
                    </time>
                  </span>
                </summary>
                <div className="bg-muted mt-3 space-y-4 rounded-md p-4">
                  <p>
                    {row.type} · Record ID <span className="select-all">{row.entityId}</span>
                  </p>
                  {row.before.length || row.after.length ? (
                    <div className="grid gap-6 md:grid-cols-2">
                      <Changes title="Before" fields={row.before} />
                      <Changes title="After" fields={row.after} />
                    </div>
                  ) : null}
                </div>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <p role="status" className="text-muted-foreground text-sm">
          {Object.keys(filters).length ? "No events match these filters." : "No audit events yet."}
        </p>
      )}
      {!invalidDates && (page > 1 || hasNext) ? (
        <nav aria-label="Audit log pages" className="flex flex-wrap items-center gap-3 text-sm">
          {page > 1 && (
            <Button asChild variant="outline" className="min-h-11">
              <Link href={href(page - 1)} prefetch={false}>
                Previous
              </Link>
            </Button>
          )}
          Page {page}
          {hasNext && (
            <Button asChild variant="outline" className="min-h-11">
              <Link href={href(page + 1)} prefetch={false}>
                Next
              </Link>
            </Button>
          )}
        </nav>
      ) : null}
    </>
  );
}

export default function AuditLogsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <PageHeader title="Audit logs" />
      <Suspense
        fallback={
          <p role="status" className="text-muted-foreground text-sm">
            Loading audit logs…
          </p>
        }
      >
        <History searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
