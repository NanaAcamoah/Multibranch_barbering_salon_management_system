"use client";

import { Check, Minus, Plus, Scissors } from "lucide-react";
import Image from "next/image";
import { useRef, useState, useTransition } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { getBranchCatalogue } from "@/server/services/catalogue";
import type { listAvailableBarbers, SaleInput } from "@/server/services/pos";
import { WorkerAvatar } from "../workers/worker-avatar";
import { submitSale } from "./actions";

type Service = Awaited<ReturnType<typeof getBranchCatalogue>>[number];
type Item = SaleInput["items"][number];

const currency = new Intl.NumberFormat("en-GH", {
  style: "currency",
  currency: "GHS",
  currencyDisplay: "code",
});

function money(pesewas: number) {
  return currency.format(pesewas / 100);
}

function serviceLabel(name: string, code?: string | null) {
  return code ? `${name} (${code})` : name;
}

function ServiceCard({
  service,
  quantity,
  change,
}: {
  service: Service;
  quantity: number;
  change: (difference: number) => void;
}) {
  const label = serviceLabel(service.name, service.code);
  return (
    <li className="bg-card text-card-foreground border-border flex min-w-0 flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-start gap-3">
        <span className="bg-muted text-muted-foreground flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md">
          {service.pictureUrl ? (
            <Image
              src={service.pictureUrl}
              alt=""
              width={56}
              height={56}
              unoptimized
              className="size-full object-cover"
            />
          ) : (
            <Scissors aria-hidden="true" className="size-5" />
          )}
        </span>
        <div className="min-w-0 wrap-anywhere">
          <p className="text-muted-foreground text-xs">{service.categoryName}</p>
          <h3 className="font-medium">{label}</h3>
          {service.description && (
            <p className="text-muted-foreground text-sm">{service.description}</p>
          )}
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold tabular-nums">{money(service.pricePesewas)}</span>
        {quantity ? (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11"
              aria-label={"Remove one " + label}
              onClick={() => change(-1)}
            >
              <Minus aria-hidden="true" />
            </Button>
            <span className="min-w-5 text-center font-medium tabular-nums">{quantity}</span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11"
              aria-label={"Add one " + label}
              onClick={() => change(1)}
            >
              <Plus aria-hidden="true" />
            </Button>
          </div>
        ) : (
          <Button type="button" variant="outline" className="min-h-11" onClick={() => change(1)}>
            <Plus aria-hidden="true" /> Add<span className="sr-only"> {label}</span>
          </Button>
        )}
      </div>
    </li>
  );
}

function SaleLines({ items, catalogue }: { items: Item[]; catalogue: Map<string, Service> }) {
  return (
    <ul className="divide-border divide-y text-sm">
      {items.map((line) => (
        <li
          key={line.serviceId}
          className="flex items-start justify-between gap-3 py-2 tabular-nums"
        >
          <div className="min-w-0 wrap-anywhere">
            <p className="font-medium">
              {serviceLabel(line.serviceName, catalogue.get(line.serviceId)?.code)}
            </p>
            <p className="text-muted-foreground">
              {line.quantity} × {money(line.pricePesewas)}
            </p>
          </div>
          <span className="shrink-0">{money(line.quantity * line.pricePesewas)}</span>
        </li>
      ))}
    </ul>
  );
}

export function PosForm({
  nextId,
  branch,
  barbers,
  services,
}: {
  nextId: string;
  branch: { id: string; name: string; code: string };
  barbers: Awaited<ReturnType<typeof listAvailableBarbers>>;
  services: Service[];
}) {
  const [barberId, setBarberId] = useState("");
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Item[]>([]);
  const [review, setReview] = useState<SaleInput>();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [pending, startTransition] = useTransition();
  const submissionId = useRef<string | null>(null);
  const barber = barbers.find((row) => row.id === barberId);
  const categories = new Map(services.map((row) => [row.categoryId, row.categoryName]));
  const activeCategory = categories.has(category) ? category : "";
  const term = search.trim().toLowerCase();
  const visible = services.filter(
    (row) =>
      (!activeCategory || activeCategory === row.categoryId) &&
      [row.name, row.code, row.description, row.categoryName].some((text) =>
        text?.toLowerCase().includes(term),
      ),
  );
  const catalogue = new Map(services.map((row) => [row.id, row]));
  const quantities = new Map(cart.map((row) => [row.serviceId, row.quantity]));
  const missing = cart.filter((row) => !catalogue.has(row.serviceId));
  const items = cart.flatMap((line) => {
    const current = catalogue.get(line.serviceId);
    return current
      ? [{ ...line, pricePesewas: current.pricePesewas, serviceName: current.name }]
      : [];
  });
  const changed = cart.some((line) => {
    const current = catalogue.get(line.serviceId);
    return (
      current && (current.pricePesewas !== line.pricePesewas || current.name !== line.serviceName)
    );
  });
  const total = items.reduce((sum, item) => sum + item.pricePesewas * item.quantity, 0);
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  const ready = barber && items.length > 0 && missing.length === 0 && Number.isSafeInteger(total);
  const staleReview = Boolean(
    review &&
    (!ready ||
      review.barberId !== barberId ||
      review.items.length !== items.length ||
      review.items.some((line, index) => {
        const current = items[index];
        return (
          line.serviceId !== current.serviceId ||
          line.quantity !== current.quantity ||
          line.pricePesewas !== current.pricePesewas ||
          line.serviceName !== current.serviceName
        );
      })),
  );

  function changeQuantity(service: Service, difference: number) {
    setSuccess("");
    setError("");
    setCart((previous) => {
      if (!previous.some((item) => item.serviceId === service.id)) {
        return [
          ...previous,
          {
            serviceId: service.id,
            serviceName: service.name,
            pricePesewas: service.pricePesewas,
            quantity: 1,
          },
        ];
      }
      return previous
        .map((item) =>
          item.serviceId === service.id ? { ...item, quantity: item.quantity + difference } : item,
        )
        .filter((item) => item.quantity > 0);
    });
  }

  function openReview(open: boolean) {
    if (pending) return;
    if (!open) return setReview(undefined);
    if (!ready) return;
    setError("");
    setSuccess("");
    submissionId.current ??= nextId;
    setReview({
      branchId: branch.id,
      barberId,
      submissionId: submissionId.current,
      items,
      totalPesewas: total,
    });
  }

  function confirm() {
    if (!review || pending || staleReview) return;
    startTransition(async () => {
      try {
        const result = await submitSale(review);
        if ("error" in result) {
          setError(result.error);
          if (result.refresh) setReview(undefined);
          return;
        }
        submissionId.current = null;
        setReview(undefined);
        setCart([]);
        setBarberId("");
        setCategory("");
        setSearch("");
        setError("");
        setSuccess(
          "Sale " + result.reference + " recorded for " + money(result.totalPesewas) + ".",
        );
      } catch {
        setError("Could not confirm the sale. Retry this same sale to check whether it was saved.");
      }
    });
  }

  return (
    <form
      onSubmit={(event) => event.preventDefault()}
      data-unsaved-changes={cart.length || undefined}
      className="min-w-0 space-y-6 xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:gap-6 xl:space-y-0"
    >
      <div className="min-w-0 space-y-6">
        <section aria-labelledby="barber-heading" className="space-y-3">
          <h2 id="barber-heading" className="text-lg font-semibold">
            Choose a barber
          </h2>
          {!barbers.length && (
            <p className="text-muted-foreground text-sm">
              No barbers are available at this branch today.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {barbers.map((person) => {
              const selected = person.id === barberId;
              return (
                <Button
                  type="button"
                  key={person.id}
                  variant="outline"
                  aria-pressed={selected}
                  className={
                    "h-auto min-w-0 justify-start gap-3 p-3 text-left whitespace-normal " +
                    (selected
                      ? "bg-accent text-accent-foreground border-primary hover:bg-accent"
                      : "bg-card")
                  }
                  onClick={() => {
                    setBarberId(person.id);
                    setSuccess("");
                    setError("");
                  }}
                >
                  <WorkerAvatar src={person.pictureUrl} />
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    <span className="block">{person.fullName}</span>
                    <span className="text-muted-foreground block text-xs font-normal tabular-nums">
                      {person.saleCount.toLocaleString("en-GH")}{" "}
                      {person.saleCount === 1 ? "customer" : "customers"} today
                    </span>
                    {person.clockedIn && (
                      <span className="text-muted-foreground block text-xs font-normal">
                        Clocked in
                      </span>
                    )}
                  </span>
                  {selected && <Check aria-hidden="true" />}
                </Button>
              );
            })}
          </div>
        </section>
        <section className="space-y-4" aria-labelledby="services-heading">
          <h2 id="services-heading" className="text-lg font-semibold">
            Services
          </h2>
          {services.length ? (
            <>
              <div className="grid gap-2">
                <Label htmlFor="search">Search services by name or code</Label>
                <Input
                  type="search"
                  name="search"
                  id="search"
                  autoComplete="off"
                  className="bg-card min-h-11"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
                {[["", "All categories"], ...categories].map(([id, name]) => (
                  <Button
                    key={id}
                    type="button"
                    aria-pressed={activeCategory === id}
                    variant={activeCategory === id ? "secondary" : "outline"}
                    className="aria-pressed:border-primary h-auto min-h-11 max-w-full py-2 wrap-anywhere whitespace-normal"
                    onClick={() => setCategory(id)}
                  >
                    {name}
                  </Button>
                ))}
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                {visible.map((service) => (
                  <ServiceCard
                    key={service.id}
                    service={service}
                    quantity={quantities.get(service.id) ?? 0}
                    change={(delta) => changeQuantity(service, delta)}
                  />
                ))}
              </ul>
              {!visible.length && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  No matching services.
                  <Button
                    type="button"
                    variant="link"
                    onClick={() => {
                      setSearch("");
                      setCategory("");
                    }}
                  >
                    Clear filters
                  </Button>
                </div>
              )}
            </>
          ) : (
            <p className="text-muted-foreground text-sm">
              No active services are available at this branch.
            </p>
          )}
        </section>
      </div>
      <section
        aria-label="Current sale"
        className="bg-card text-card-foreground border-border sticky bottom-0 z-10 max-h-[50dvh] min-w-0 space-y-3 self-start overflow-y-auto rounded-lg border p-4 xl:top-36 xl:bottom-auto xl:max-h-[calc(100dvh-10rem)]"
      >
        <div className="hidden space-y-3 xl:block">
          <h2 className="text-lg font-semibold">Current sale</h2>
          <p className="text-sm wrap-anywhere">{barber?.fullName ?? "Choose a barber"}</p>
          <SaleLines items={items} catalogue={catalogue} />
        </div>
        {success && (
          <p role="status" className="text-status-success-fg text-sm font-medium">
            {success}
          </p>
        )}
        {error && !review && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        {changed && (
          <p
            role="status"
            className="text-status-warning-fg bg-status-warning-bg rounded-md p-2 text-sm"
          >
            Service details changed. Check the updated prices before confirming.
          </p>
        )}
        {missing.length > 0 && (
          <div className="text-sm">
            <p className="wrap-anywhere">
              Unavailable services include {missing.map((item) => item.serviceName).join(", ")}.
            </p>
            <Button type="button" variant="link" onClick={() => setCart(items)}>
              Remove unavailable services
            </Button>
          </div>
        )}
        {!barber && cart.length > 0 && (
          <p className="text-muted-foreground text-sm">Choose an available barber to continue.</p>
        )}
        <div
          className="flex flex-wrap items-center justify-between gap-2 tabular-nums"
          aria-live="polite"
        >
          <span className="text-sm">
            {count} {count === 1 ? "service" : "services"}
          </span>
          <strong className="text-lg">{money(total)}</strong>
        </div>
        <AlertDialog open={Boolean(review)} onOpenChange={openReview}>
          <AlertDialogTrigger asChild>
            <Button type="button" disabled={!ready || pending} className="min-h-11 w-full">
              Review sale
            </Button>
          </AlertDialogTrigger>
          {review && (
            <AlertDialogContent
              className="max-h-[90dvh] overflow-y-auto overscroll-contain"
              onEscapeKeyDown={(event) => {
                if (pending) event.preventDefault();
              }}
            >
              <AlertDialogHeader>
                <AlertDialogTitle>Confirm sale</AlertDialogTitle>
                <AlertDialogDescription className="wrap-anywhere">
                  {barber?.fullName} · {branch.name} ({branch.code})
                </AlertDialogDescription>
              </AlertDialogHeader>
              {barber && !barber.clockedIn && (
                <p className="text-muted-foreground text-sm">You can record this sale now.</p>
              )}
              <SaleLines items={review.items} catalogue={catalogue} />
              {staleReview && !pending ? (
                <p role="alert" className="text-destructive text-sm">
                  {barber
                    ? "The services or prices changed."
                    : "This barber is no longer available."}{" "}
                  Go back to the sale and review it again.
                </p>
              ) : null}
              <div className="flex flex-wrap justify-between gap-3 font-semibold tabular-nums">
                <span>Total</span>
                {money(review.totalPesewas)}
              </div>
              {error && (
                <p role="alert" className="text-destructive text-sm">
                  {error}
                </p>
              )}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={pending} className="min-h-11">
                  Back to sale
                </AlertDialogCancel>
                <Button
                  type="button"
                  className="min-h-11"
                  disabled={pending || staleReview}
                  onClick={confirm}
                >
                  {pending ? "Recording…" : "Record sale"}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          )}
        </AlertDialog>
      </section>
    </form>
  );
}
