import { randomUUID } from "node:crypto";
import Link from "next/link";
import { getPayrollEntries, type getEarningsPreview } from "@/server/services/payroll";
import { formatPesewas, reportDate } from "../dashboard/sales-report";
import { PayrollEntryForm } from "./payroll-entry-form";
import { repaymentLabel } from "./repayment";

type Preview = NonNullable<Awaited<ReturnType<typeof getEarningsPreview>>>;
type Advance = Preview["advances"][number];

export function AdvanceDetails({ advance }: { advance: Advance }) {
  const a = advance;
  return (
    <div className="space-y-3">
      <p>
        {reportDate(a.date)} · {repaymentLabel(a)} from {reportDate(a.start)}
      </p>
      <dl className="grid grid-cols-1 gap-2 tabular-nums sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">Principal</dt>
          <dd>{formatPesewas(BigInt(a.amount))}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Repaid</dt>
          <dd>{formatPesewas(a.recovered)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Outstanding</dt>
          <dd className="font-semibold">{formatPesewas(a.outstanding)}</dd>
        </div>
      </dl>
      {a.repayments.length ? (
        <details>
          <summary className="cursor-pointer py-2 font-medium">
            Repayment history ({a.repayments.length})
          </summary>
          <ul className="space-y-2">
            {a.repayments.map((r) => (
              <li className="flex flex-wrap justify-between gap-2" key={r.date}>
                <span>{reportDate(r.date)}</span>
                <span className="tabular-nums">{formatPesewas(r.amount)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : (
        <p className="text-muted-foreground">No repayments recorded.</p>
      )}
    </div>
  );
}

export function EntryHistory({
  bonuses,
  advances,
  names,
}: {
  bonuses: Preview["bonuses"];
  advances: Advance[];
  names?: Map<string, string>;
}) {
  return (
    <ul className="divide-border divide-y">
      {bonuses.map((b) => (
        <li className="flex flex-wrap justify-between gap-2 py-4" key={b.id}>
          <div className="min-w-0 space-y-1 wrap-anywhere">
            {names && <p className="font-medium">{names.get(b.workerId)}</p>}
            <p>
              {reportDate(b.date)} · {b.reason}
            </p>
          </div>
          <span className="font-medium tabular-nums">{formatPesewas(BigInt(b.amount))}</span>
        </li>
      ))}
      {advances.map((a) => (
        <li className="space-y-2 py-4" key={a.id}>
          {names && <p className="font-medium">{names.get(a.workerId)}</p>}
          <AdvanceDetails advance={a} />
        </li>
      ))}
    </ul>
  );
}

export async function PayrollEntries({
  kind,
  saved,
}: {
  kind: "bonus" | "advance";
  saved?: string | string[];
}) {
  const { eligible, staff, today, bonuses, advances } = await getPayrollEntries(kind);
  const names = new Map(staff.map((w) => [w.id, w.name + " · " + w.staffId]));
  const bonus = kind === "bonus";
  const confirmed = (advances?.history ?? bonuses).some((r) => r.id === saved);
  return (
    <div className="space-y-5 text-sm">
      {confirmed && (
        <p role="status" className="bg-status-success-bg text-status-success-fg rounded-md p-3">
          {bonus ? "Bonus awarded." : "Advance recorded."}
        </p>
      )}
      <section className="bg-card border-border space-y-4 rounded-lg border p-5">
        <h2 className="text-lg font-semibold">{bonus ? "Award a bonus" : "Record an advance"}</h2>
        <p className="text-muted-foreground">
          {bonus
            ? "A one-time bonus adds to the worker’s gross earnings on the selected payday."
            : "Record money already given to staff. Repayments are interest-free and share the worker’s payroll recovery limit."}
        </p>
        {eligible.length ? (
          <PayrollEntryForm
            key={kind + String(saved)}
            kind={kind}
            nextId={randomUUID()}
            today={today}
            workers={eligible}
          />
        ) : (
          <p>
            No eligible staff.{" "}
            <Link className="underline" href="/payroll">
              Check staff compensation
            </Link>
          </p>
        )}
      </section>
      <section className="bg-card border-border space-y-3 rounded-lg border p-5">
        <h2 className="text-lg font-semibold">{bonus ? "Bonus history" : "Advance history"}</h2>
        {advances && (
          <div className="bg-muted flex flex-wrap gap-4 rounded-md p-3 tabular-nums">
            <p>
              Repaid <strong>{formatPesewas(advances.recovered)}</strong>
            </p>
            <p>
              Outstanding <strong>{formatPesewas(advances.outstanding)}</strong>
            </p>
          </div>
        )}
        {bonuses.length || advances?.history.length ? (
          <EntryHistory names={names} bonuses={bonuses} advances={advances?.history ?? []} />
        ) : (
          <p className="text-muted-foreground">
            {bonus ? "No bonuses recorded." : "No advances recorded."}
          </p>
        )}
      </section>
    </div>
  );
}
