import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppNavigationLink } from "@/components/layout/app-navigation-link";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { getReplacementServices } from "@/server/services/catalogue";
import { getTransaction } from "@/server/services/transactions";
import { formatPesewas } from "../../dashboard/sales-report";
import { decimalText } from "../../workers/compensation";
import { CorrectionForm } from "../correction-form";
import {
  historyFilters,
  historyUrl,
  money,
  paymentLabel,
  SaleStatus,
  serviceDate,
  type SearchParams,
} from "../transaction-display";

type Props = { params: Promise<{ id: string }>; searchParams: SearchParams };

async function Details({ params, searchParams }: Props) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const sale = await getTransaction(id);
  if (!sale) notFound();
  const filters = historyFilters(query);
  const details = [
    ["Branch", sale.branch],
    ["Barber", sale.barber],
    ["Recorded by", sale.recorder ?? "Super Admin"],
    ["Payment method", paymentLabel(sale.paymentMethod)],
    ["Service time (Ghana)", serviceDate(sale.serviceTime)],
  ];
  if (sale.commission) {
    details.push([
      "Gross commission",
      decimalText(sale.commission.rateBps) + "% · " + formatPesewas(sale.commission.amountPesewas),
    ]);
  }
  const services = sale.canReplace ? await getReplacementServices(sale.branchId) : undefined;
  const original = new Set(sale.items.map((item) => item.serviceId));
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Button asChild variant="outline">
        <AppNavigationLink href={historyUrl(filters)}>Back to transactions</AppNavigationLink>
      </Button>
      <PageHeader title={sale.reference} actions={<SaleStatus status={sale.status} />} />
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
      <section className="border-border bg-card rounded-lg border p-4">
        <h2 className="font-semibold">Services</h2>
        <ul className="divide-border divide-y text-sm">
          {sale.items.map((item) => (
            <li key={item.serviceId} className="flex justify-between gap-3 py-3 tabular-nums">
              <div className="wrap-anywhere">
                {item.serviceName}
                <p className="text-muted-foreground">
                  {item.quantity} × {money(item.pricePesewas)}
                </p>
              </div>
              <span className="shrink-0">{money(item.quantity * item.pricePesewas)}</span>
            </li>
          ))}
        </ul>
        <p className="border-border flex justify-between gap-2 border-t pt-3 font-semibold tabular-nums">
          <span>{sale.status === "VOIDED" ? "Voided total" : "Total"}</span>
          {money(sale.totalPesewas)}
        </p>
      </section>
      {sale.voidedAt ? (
        <section className="bg-muted space-y-2 rounded-lg p-4 text-sm">
          <h2 className="font-semibold">Voided on {serviceDate(sale.voidedAt)}</h2>
          <p className="wrap-anywhere whitespace-pre-wrap">{sale.voidReason}</p>
          <p className="text-muted-foreground">Excluded from service counts and revenue.</p>
        </section>
      ) : null}
      {sale.links.map((link) => (
        <p key={link.id} className="text-sm">
          {link.label}{" "}
          <AppNavigationLink className="text-primary underline" href={historyUrl(filters, link.id)}>
            {link.reference}
          </AppNavigationLink>
        </p>
      ))}
      {sale.canVoid ? (
        <CorrectionForm
          key={id}
          id={id}
          reference={sale.reference}
          items={sale.items}
          available={services?.filter((item) => !original.has(item.serviceId))}
        />
      ) : null}
    </div>
  );
}

export default function TransactionPage(props: Props) {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted-foreground text-sm">
          Loading transaction…
        </p>
      }
    >
      <Details {...props} />
    </Suspense>
  );
}
