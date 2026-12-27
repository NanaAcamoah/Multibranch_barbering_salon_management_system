import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CompensationError,
  listMyPayslips,
  payrollDocuments,
  type PayslipData,
} from "@/server/services/payroll";
import { reportDate } from "../dashboard/sales-report";
import { money, statementLines } from "./statement";
import { PrintPayslip } from "./print-payslip";

export function Payslip({ slip }: { slip: PayslipData }) {
  return (
    <article
      data-payslip
      className="bg-card border-border mx-auto max-w-2xl rounded-lg border p-5 text-sm sm:p-8 print:border-0 print:p-0"
    >
      <div className="border-border mb-5 flex items-center gap-4 border-b pb-5">
        <Image width={60} height={60} src="/images/logo.png" alt="" />
        <div>
          <p className="text-muted-foreground font-medium">EddGima</p>
          <h2 className="text-xl font-semibold">Payslip · {reportDate(slip.payday)}</h2>
        </div>
      </div>
      <dl className="space-y-2 tabular-nums">
        {statementLines(slip).map(({ label, value, strong }, index) => (
          <div
            key={index}
            className={
              "flex break-inside-avoid flex-wrap justify-between gap-x-4 gap-y-1 " +
              (strong ? "border-border border-t pt-3 font-semibold first:border-0" : "")
            }
          >
            <dt className="min-w-0 wrap-anywhere">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground mt-6 text-xs">
        Earnings are from the saved approval. Payments and balances reflect current records for this
        payday.
      </p>
    </article>
  );
}

export async function PayslipView({ id, personal = false }: { id: string; personal?: boolean }) {
  const back = personal ? "/earnings" : "/payroll?view=periods";
  let data;
  try {
    data = await payrollDocuments({ slip: id });
  } catch (error) {
    if (!(error instanceof CompensationError)) throw error;
  }
  const slip = data?.slips[0];
  return (
    <section className="space-y-4">
      <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-2 print:hidden">
        <Button asChild variant="outline" className="min-h-11">
          <Link href={back}>{personal ? "My Earnings" : "Payroll periods"}</Link>
        </Button>
        {slip && (
          <>
            <PrintPayslip />
            <Button className="min-h-11" asChild>
              <a href={"/payroll/export?type=pdf&slip=" + slip.id} download>
                Download PDF
              </a>
            </Button>
          </>
        )}
      </div>
      {slip ? <Payslip slip={slip} /> : <p role="status">Payslip unavailable.</p>}
    </section>
  );
}

export async function MyPayslips() {
  const rows = await listMyPayslips();
  return (
    <section className="bg-card border-border rounded-lg border p-5 text-sm">
      <h2 className="text-lg font-semibold">My payslips</h2>
      {rows.length ? (
        <ul className="divide-border max-h-80 divide-y overflow-y-auto">
          {rows.map((r) => (
            <li key={r.id}>
              <Link
                className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-3 underline"
                href={"/earnings?slip=" + r.id}
              >
                <span>
                  {reportDate(r.payday)} · Approval {r.revision}
                </span>
                <span className="tabular-nums">Net {money(r.gross - r.recovered)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground mt-2">
          Your payslips will appear here after payroll approval.
        </p>
      )}
    </section>
  );
}

export function ExportPayroll({ today }: { today: string }) {
  return (
    <section className="bg-card border-border space-y-4 rounded-lg border p-5 text-sm">
      <h2 className="text-lg font-semibold">Monthly exports</h2>
      <p className="text-muted-foreground">
        Earnings, commissions and outstanding balances use approved paydays in the selected month.
        Payment history uses the payment date. The latest approval counts once per payday.
      </p>
      <form action="/payroll/export" method="get" className="flex flex-wrap items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="month">Month</Label>
          <Input
            type="month"
            name="month"
            id="month"
            className="min-h-11"
            defaultValue={today.slice(0, 7)}
            required
          />
        </div>
        <Button type="submit" variant="outline" className="min-h-11" name="type" value="pdf">
          Download PDF summary
        </Button>
        <Button type="submit" className="min-h-11" name="type" value="xlsx">
          Download Excel workbook
        </Button>
      </form>
    </section>
  );
}
