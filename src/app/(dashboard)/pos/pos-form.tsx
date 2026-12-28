"use client";

import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Scissors,
  Search,
  TrendingUp,
} from "lucide-react";
import Image from "next/image";
import { Popover } from "radix-ui";
import { type RefObject, useRef, useState, useTransition } from "react";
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
import { useIsMobile } from "@/hooks/use-mobile";
import type { getBranchCatalogue } from "@/server/services/catalogue";
import type { listAvailableBarbers, SaleInput } from "@/server/services/pos";
import { paymentLabel } from "../transactions/transaction-display";
import { WorkerAvatar } from "../workers/worker-avatar";
import { submitSale } from "./actions";

type Service = Awaited<ReturnType<typeof getBranchCatalogue>>[number];
type Barber = Awaited<ReturnType<typeof listAvailableBarbers>>[number];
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

function BarberDetails({ person }: { person: Barber }) {
  return (
    <>
      <WorkerAvatar src={person.pictureUrl} />
      <span className="min-w-0 flex-1 wrap-anywhere">
        <span className="block">{person.fullName}</span>
        <span className="text-muted-foreground block text-xs font-normal tabular-nums">
          {person.saleCount.toLocaleString("en-GH")}{" "}
          {person.saleCount === 1 ? "customer" : "customers"} today
          {person.clockedIn && (
            <span className="text-status-success-fg ml-2 font-medium">Clocked in</span>
          )}
        </span>
      </span>
    </>
  );
}

function BarberPicker({
  barbers,
  selected,
  onSelect,
  trigger,
}: {
  barbers: Barber[];
  selected?: Barber;
  onSelect: (id: string) => void;
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const matches = barbers
    .filter((person) => person.fullName.toLowerCase().includes(term))
    .sort((a, b) => Number(b.clockedIn) - Number(a.clockedIn));
  return (
    <Popover.Root
      onOpenChange={(open) => {
        if (!open) setSearch("");
      }}
    >
      <Popover.Trigger asChild>
        <Button
          ref={trigger}
          type="button"
          variant="outline"
          className="bg-card h-auto min-h-12 w-full min-w-0 scroll-mt-36 justify-start gap-3 p-3 text-left whitespace-normal sm:max-w-md"
        >
          {selected ? (
            <>
              <BarberDetails person={selected} />
              <span className="text-primary">Change</span>
            </>
          ) : (
            <>
              <Search aria-hidden="true" className="text-muted-foreground" />
              <span className="flex-1">Search or select a barber</span>
              <span className="text-muted-foreground tabular-nums">{barbers.length}</span>
            </>
          )}
          <ChevronDown aria-hidden="true" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          collisionPadding={12}
          aria-label="Choose a barber"
          className="bg-popover text-popover-foreground border-border z-50 flex max-h-(--radix-popover-content-available-height) w-(--radix-popover-trigger-width) flex-col gap-2 rounded-lg border p-2 shadow-md"
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            const controls = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>("input,button"),
            );
            const index = controls.indexOf(event.target as HTMLElement);
            event.preventDefault();
            controls[index + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
          }}
        >
          <Input
            name="barber-search"
            type="search"
            aria-label="Search barbers by name"
            placeholder="Search by name…"
            autoComplete="off"
            className="min-h-11"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div key={term} className="max-h-80 overflow-y-auto overscroll-contain">
            {matches.map((person) => (
              <Popover.Close key={person.id} asChild>
                <Button
                  type="button"
                  variant="ghost"
                  aria-pressed={person.id === selected?.id}
                  className="aria-pressed:bg-accent h-auto min-h-16 w-full justify-start gap-3 py-2 text-left whitespace-normal focus-visible:ring-inset"
                  onClick={() => onSelect(person.id)}
                >
                  <BarberDetails person={person} />
                  {person.id === selected?.id && <Check aria-hidden="true" />}
                </Button>
              </Popover.Close>
            ))}
            {!matches.length && (
              <p role="status" className="text-muted-foreground p-3 text-sm">
                No matching barbers.
              </p>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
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
    <li className="min-w-0">
      <Button
        type="button"
        variant="outline"
        onClick={() => change(1)}
        aria-label={`Add ${label}, ${service.categoryName}, ${money(service.pricePesewas)}. ${quantity} in sale`}
        className={
          "hover:border-primary h-full w-full min-w-0 scroll-mt-80 scroll-mb-36 flex-col items-stretch justify-start gap-2 p-2.5 text-left whitespace-normal sm:p-3 xl:scroll-mb-4 " +
          (quantity
            ? "bg-accent border-primary text-accent-foreground hover:bg-accent hover:text-accent-foreground"
            : "bg-card text-card-foreground")
        }
      >
        <span className="flex items-center gap-2">
          <span className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md">
            {service.pictureUrl ? (
              <Image
                src={service.pictureUrl}
                alt=""
                width={36}
                height={36}
                unoptimized
                className="size-full object-cover"
              />
            ) : (
              <Scissors aria-hidden="true" className="size-4" />
            )}
          </span>
          <span className="min-w-0 wrap-anywhere">
            <span className="text-muted-foreground block text-xs font-normal">
              {service.categoryName}
            </span>
            <span className="block font-semibold">{label}</span>
          </span>
        </span>
        {service.description && (
          <span className="text-muted-foreground text-xs font-normal wrap-anywhere">
            {service.description}
          </span>
        )}
        <span className="mt-auto flex flex-wrap items-center justify-between gap-1">
          <span className="font-semibold tabular-nums">{money(service.pricePesewas)}</span>
          <span
            className={`flex min-h-7 min-w-7 items-center justify-center gap-1 rounded-md px-1.5 tabular-nums ${quantity ? "bg-primary text-primary-foreground" : "bg-accent text-accent-foreground"}`}
          >
            {quantity > 0 && quantity}
            <Plus aria-hidden="true" />
          </span>
        </span>
      </Button>
    </li>
  );
}

function SaleLines({
  items,
  catalogue,
  onChange,
}: {
  items: Item[];
  catalogue: Map<string, Service>;
  onChange?: (service: Service, difference: number) => void;
}) {
  return (
    <ul className="divide-border divide-y text-sm">
      {items.map((line) => {
        const service = catalogue.get(line.serviceId);
        const label = serviceLabel(line.serviceName, service?.code);
        return (
          <li key={line.serviceId} className="space-y-1 py-2 tabular-nums">
            <div className="flex flex-wrap items-start justify-between gap-x-2">
              <span className="min-w-0 font-medium wrap-anywhere">{label}</span>
              <span>{money(line.quantity * line.pricePesewas)}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-muted-foreground">
                {line.quantity} × {money(line.pricePesewas)}
              </span>
              {onChange && service && (
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-11"
                    aria-label={"Remove one " + label}
                    onClick={() => onChange(service, -1)}
                  >
                    <Minus aria-hidden="true" />
                  </Button>
                  <span className="min-w-5 text-center font-medium">{line.quantity}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-11"
                    aria-label={"Add one " + label}
                    onClick={() => onChange(service, 1)}
                  >
                    <Plus aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>
          </li>
        );
      })}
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
  barbers: Barber[];
  services: Service[];
}) {
  const [barberId, setBarberId] = useState("");
  const [category, setCategory] = useState("popular");
  const [page, setPage] = useState(1);
  const [cartOpen, setCartOpen] = useState(false);
  const barberTrigger = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLElement>(null);
  const pageSize = useIsMobile() ? 6 : 12;
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Item[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<SaleInput["paymentMethod"]>();
  const [review, setReview] = useState<SaleInput>();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [pending, startTransition] = useTransition();
  const submissionId = useRef<string | null>(null);
  const barber = barbers.find((row) => row.id === barberId);
  const popular = services
    .filter((row) => row.popularRank)
    .sort((a, b) => (a.popularRank ?? 0) - (b.popularRank ?? 0));
  const filters = new Map<string, string>();
  if (popular.length) filters.set("popular", "Popular");
  filters.set("", "All");
  for (const row of services) filters.set(row.categoryId, row.categoryName);
  const activeCategory = filters.has(category) ? category : "";
  const term = search.trim().toLowerCase();
  const visible =
    activeCategory === "popular"
      ? popular
      : services.filter(
          (row) =>
            (!activeCategory || activeCategory === row.categoryId) &&
            (!term ||
              [row.name, row.code, row.description, row.categoryName].some((text) =>
                text?.toLowerCase().includes(term),
              )),
        );
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const offset = (currentPage - 1) * pageSize;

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
  const ready =
    barber &&
    paymentMethod &&
    items.length > 0 &&
    missing.length === 0 &&
    Number.isSafeInteger(total);
  const staleReview = Boolean(
    review &&
    (!ready ||
      review.barberId !== barberId ||
      review.paymentMethod !== paymentMethod ||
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

  function goToPage(next: number) {
    setPage(next);
    if (results.current && results.current.getBoundingClientRect().top < 0) {
      results.current.scrollIntoView({ block: "start" });
    }
  }

  function changeQuantity(service: Service, difference: number) {
    setSuccess("");
    setError("");
    if (!cart.length) setPaymentMethod(undefined);
    setCart((previous) => {
      if (!previous.some((item) => item.serviceId === service.id)) {
        if (difference < 0) return previous;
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
    if (!ready || !paymentMethod) return;
    setError("");
    setSuccess("");
    submissionId.current ??= nextId;
    setReview({
      branchId: branch.id,
      barberId,
      submissionId: submissionId.current,
      paymentMethod,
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
        setPaymentMethod(undefined);
        setBarberId("");
        setCategory("popular");
        setPage(1);
        setCartOpen(false);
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
        <section aria-labelledby="barber-heading" className="space-y-2">
          <h2 id="barber-heading" className="text-lg font-semibold">
            {barber ? "Barber" : "Choose a barber"}
          </h2>
          {!barbers.length ? (
            <p className="text-muted-foreground text-sm">
              No barbers are available at this branch today.
            </p>
          ) : (
            <BarberPicker
              barbers={barbers}
              selected={barber}
              trigger={barberTrigger}
              onSelect={(id) => {
                setBarberId(id);
                setSuccess("");
                setError("");
              }}
            />
          )}
        </section>
        <section ref={results} aria-labelledby="services-heading" className="scroll-mt-32">
          <div className="bg-background relative z-10 space-y-2 pb-3 [@media(min-height:42rem)]:sticky [@media(min-height:42rem)]:top-32">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="services-heading" className="text-lg font-semibold">
                Services
              </h2>
              {pageCount > 1 && (
                <nav aria-label="Service pages" className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-11"
                    aria-label="Previous page of services"
                    disabled={currentPage === 1}
                    onClick={() => goToPage(currentPage - 1)}
                  >
                    <ChevronLeft aria-hidden="true" />
                  </Button>
                  <span className="text-sm tabular-nums" aria-live="polite">
                    {currentPage} of {pageCount}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-11"
                    aria-label="Next page of services"
                    disabled={currentPage === pageCount}
                    onClick={() => goToPage(currentPage + 1)}
                  >
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </nav>
              )}
            </div>
            {services.length > 0 && (
              <>
                <Label className="sr-only" htmlFor="search">
                  Search services by name or code
                </Label>
                <div className="relative">
                  <Search
                    aria-hidden="true"
                    className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                  />
                  <Input
                    type="search"
                    name="search"
                    id="search"
                    autoComplete="off"
                    spellCheck={false}
                    className="bg-card min-h-11 pl-9"
                    placeholder="Search services by name or code…"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setCategory("");
                      goToPage(1);
                    }}
                  />
                </div>
                <div
                  className="flex gap-2 overflow-x-auto py-1"
                  role="group"
                  aria-label="Filter by category"
                >
                  {Array.from(filters).map(([id, name]) => (
                    <Button
                      key={id}
                      type="button"
                      aria-pressed={activeCategory === id}
                      variant={activeCategory === id ? "default" : "outline"}
                      className="min-h-11 max-w-full py-2 wrap-anywhere whitespace-normal focus-visible:ring-inset"
                      onClick={() => {
                        setCategory(id);
                        if (id === "popular") setSearch("");
                        goToPage(1);
                      }}
                    >
                      {id === "popular" && <TrendingUp aria-hidden="true" />}
                      {name}
                    </Button>
                  ))}
                </div>
              </>
            )}
          </div>
          <div>
            {visible.length ? (
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] sm:gap-3">
                {visible.slice(offset, offset + pageSize).map((service) => (
                  <ServiceCard
                    key={service.id}
                    service={service}
                    quantity={quantities.get(service.id) ?? 0}
                    change={(delta) => changeQuantity(service, delta)}
                  />
                ))}
              </ul>
            ) : services.length ? (
              <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
                No matching services.
                <Button
                  type="button"
                  variant="link"
                  onClick={() => {
                    setSearch("");
                    setCategory("");
                    setPage(1);
                  }}
                >
                  Clear filters
                </Button>
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">
                No active services are available at this branch.
              </p>
            )}
          </div>
        </section>
      </div>
      <section
        aria-label="Current sale"
        className="bg-card text-card-foreground border-border sticky bottom-0 z-10 max-h-[50dvh] min-w-0 space-y-2 self-start overflow-y-auto overscroll-contain rounded-lg border p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] xl:top-36 xl:bottom-auto xl:max-h-[calc(100dvh-10rem)] xl:space-y-3 xl:p-4"
      >
        <h2 className="hidden text-lg font-semibold xl:block">Current sale</h2>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 w-full justify-between tabular-nums xl:hidden"
          aria-expanded={cartOpen}
          aria-controls="sale-details"
          onClick={() => setCartOpen(!cartOpen)}
        >
          <span className="sr-only">{cartOpen ? "Hide details" : "View details"}</span>
          <span className="min-w-0 text-left">
            <span className="block truncate">{barber?.fullName ?? "Current sale"}</span>
            <span className="text-muted-foreground block text-xs">
              {count} {count === 1 ? "service" : "services"}
            </span>
          </span>
          <strong className="ml-auto">{money(total)}</strong>
          <ChevronDown aria-hidden="true" className={cartOpen ? "" : "rotate-180"} />
        </Button>
        <div
          id="sale-details"
          className={`max-h-[max(7rem,calc(50dvh-13rem))] overflow-y-auto xl:max-h-[max(7rem,calc(100dvh-27rem))] ${cartOpen ? "block" : "hidden xl:block"}`}
        >
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0 wrap-anywhere">{barber?.fullName ?? "Choose a barber"}</span>
            {barbers.length > 0 && (
              <Button
                type="button"
                variant="link"
                className="min-h-11"
                onClick={() => {
                  setCartOpen(false);
                  barberTrigger.current?.scrollIntoView({ block: "start" });
                  barberTrigger.current?.click();
                }}
              >
                {barber ? "Change" : "Choose"}
              </Button>
            )}
          </div>
          <SaleLines items={items} catalogue={catalogue} onChange={changeQuantity} />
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
          className="sr-only flex flex-wrap items-center justify-between gap-2 tabular-nums xl:not-sr-only"
          aria-live="polite"
        >
          <span className="text-sm">
            {count} {count === 1 ? "service" : "services"}
          </span>
          <strong className="text-lg">{money(total)}</strong>
        </div>
        {cart.length > 0 && (
          <fieldset className="min-w-0" disabled={pending}>
            <legend className="mb-1.5 text-sm font-medium">Payment method (required)</legend>
            <div className="grid grid-cols-[2fr_3fr] gap-2">
              {(["CASH", "MOBILE_MONEY"] as const).map((method) => (
                <label
                  key={method}
                  className="border-input has-checked:border-primary has-checked:bg-accent has-checked:text-accent-foreground has-focus-visible:ring-ring flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-2 text-sm font-medium has-focus-visible:ring-2"
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    required
                    value={method}
                    checked={paymentMethod === method}
                    onChange={() => setPaymentMethod(method)}
                    className="accent-primary size-4 shrink-0"
                  />
                  {paymentLabel(method)}
                </label>
              ))}
            </div>
          </fieldset>
        )}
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
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <span>Payment method</span>
                <strong>{paymentLabel(review.paymentMethod)}</strong>
              </div>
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
