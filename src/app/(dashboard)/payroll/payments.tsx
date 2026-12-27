import { randomUUID } from "node:crypto";
import Link from "next/link";
import { getPayments } from "@/server/services/payroll";
import { formatPesewas, reportDate } from "../dashboard/sales-report";
import { PaymentForm } from "./payment-form";
import { paymentMethods, type PaymentAction } from "./payment-options";
import type { PayrollFilters } from "./periods";
import { Button } from "@/components/ui/button";

function decimal(amount: bigint) {
  const digits = String(amount).padStart(3, "0");
  return digits.slice(0, -2) + "." + digits.slice(-2);
}

const stamp = new Intl.DateTimeFormat("en-GH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Accra",
});
export async function Payments({
  personal = false,
  filters = {},
}: {
  personal?: boolean;
  filters?: PayrollFilters;
}) {
  const { workers, history, today } = await getPayments(personal);
  const people = new Map(workers.map((w) => [w.id, w]));
  const worker = personal ? workers[0] : people.get(String(filters.worker ?? ""));
  const disputes = !personal && filters.status === "Disputed";
  const entries = history.filter(
    (p) => (!worker || worker.id === p.workerId) && (!disputes || p.status === "Disputed"),
  );
  const recipient = (w: (typeof workers)[number]) => ({
    id: w.id,
    label: w.name + " · " + w.staffId + (w.inactive ? " · Inactive" : ""),
    balance: decimal(w.balance),
    version: w.version,
  });
  const eligible = workers
    .filter((w) => (!worker || w.id === worker.id) && w.balance > BigInt(0))
    .map(recipient);
  if (personal && !worker) return null;
  return (
    <section className="space-y-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          {personal ? "My payments" : disputes ? "Disputed payments" : "Payments"}
          {!personal && worker ? " · " + worker.name : ""}
        </h2>
        {!personal && (
          <div className="flex flex-wrap gap-2">
            {(worker || disputes) && (
              <Button variant="outline" asChild>
                <Link href="/payroll?view=payments">All payments</Link>
              </Button>
            )}
            {!disputes && (
              <Button variant="outline" asChild>
                <Link href="/payroll?view=payments&status=Disputed">
                  Disputes ({history.filter((p) => p.status === "Disputed").length})
                </Link>
              </Button>
            )}
          </div>
        )}
      </div>
      {worker && (
        <div className="bg-muted grid gap-2 rounded-lg p-4 tabular-nums sm:grid-cols-2">
          <p>
            Total paid <strong>{formatPesewas(worker.paid)}</strong>
          </p>
          <p>
            Approved outstanding <strong>{formatPesewas(worker.balance)}</strong>
          </p>
          {worker.carried > BigInt(0) && (
            <p>Overpayment carried forward {formatPesewas(worker.carried)}</p>
          )}
        </div>
      )}
      {!personal && !disputes && (
        <section className="bg-card border-border space-y-3 rounded-lg border p-5">
          <h3 className="font-semibold">Record payments</h3>
          {eligible.length ? (
            <>
              <p className="text-muted-foreground">
                Record money already paid outside the app. Each payment covers the oldest approved
                balance first.
              </p>
              <PaymentForm
                key={eligible.map((w) => w.version).join(",")}
                nextId={randomUUID()}
                workers={eligible}
                today={today}
                options={{ RECORD: "Record payment" }}
              />
            </>
          ) : (
            <p>
              No approved balances to pay.{" "}
              <Link className="underline" href="/payroll?view=periods">
                Review payroll periods
              </Link>
            </p>
          )}
        </section>
      )}
      <h3 className="font-semibold">Payment history</h3>
      {!entries.length && (
        <p className="text-muted-foreground">
          {disputes ? "No open disputes." : "No payments recorded yet."}
        </p>
      )}
      {entries.map((p) => {
        const person = people.get(p.workerId)!;
        const options: Partial<Record<PaymentAction, string>> = {};
        if (personal && p.status === "Awaiting confirmation") {
          options.RECEIVED = "Mark received";
          options.DISPUTED = "Dispute payment";
        }
        if (!personal && !p.reversed) {
          if (p.status === "Disputed") options.CONFIRMED = "Confirm payment";
          options.REPLACED = "Correct and replace";
          options.VOIDED = "Void payment";
        }
        return (
          <article
            key={p.id}
            className="bg-card border-border space-y-3 rounded-lg border p-5 wrap-anywhere"
          >
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                {!personal && (
                  <Link
                    href={"/payroll?view=payments&worker=" + person.id}
                    className="font-semibold underline underline-offset-4"
                  >
                    {person.name} · {person.staffId}
                  </Link>
                )}
                <p>
                  {paymentMethods[p.method]} · {reportDate(p.date)}
                </p>
              </div>
              <div className="sm:text-right">
                <p className="font-semibold tabular-nums">{formatPesewas(p.amount)}</p>
                <p
                  className={p.status === "Disputed" ? "text-destructive" : "text-muted-foreground"}
                >
                  {p.status}
                </p>
              </div>
            </div>
            {p.reference && <p>Reference · {p.reference}</p>}
            {!personal && p.notes && <p>{p.notes}</p>}
            {p.replacesId && <p>Replacement payment</p>}
            <details>
              <summary className="cursor-pointer py-2 font-medium">Allocation and history</summary>
              <div className="text-muted-foreground space-y-1">
                <p>Recorded by Super Admin · {stamp.format(p.recordedAt)}</p>
                {p.allocations.map((a) => (
                  <p key={a.approvalId}>
                    {reportDate(a.payday)} · {formatPesewas(a.amount)}
                    {p.reversed ? " · Reversed" : ""}
                  </p>
                ))}
                {p.events.map((e) => (
                  <p key={e.id}>
                    {e.kind[0] + e.kind.slice(1).toLowerCase()} · {stamp.format(e.createdAt)}
                    {e.reason ? " · " + e.reason : ""}
                  </p>
                ))}
              </div>
            </details>
            {p.events
              .filter((e) => e.reason)
              .map((e) => (
                <p key={e.id}>
                  {e.kind === "DISPUTED" ? "Dispute" : "Owner response"} · {e.reason}
                </p>
              ))}
            {Object.keys(options).length > 0 && (
              <details open={personal || p.status === "Disputed"}>
                <summary className="cursor-pointer py-2 font-medium">
                  {personal ? "Respond to payment" : "Manage payment"}
                </summary>
                <PaymentForm
                  key={p.status + person.version}
                  nextId={randomUUID()}
                  today={today}
                  workers={[recipient(person)]}
                  options={options}
                  original={{
                    id: p.id,
                    date: p.date,
                    method: p.method,
                    amount: decimal(p.amount),
                    notes: personal ? null : p.notes,
                    reference: p.reference,
                  }}
                />
              </details>
            )}
          </article>
        );
      })}
    </section>
  );
}
