import { randomUUID } from "node:crypto";
import { ChevronRight, Pencil, Scissors } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getCatalogue } from "@/server/services/catalogue";
import { DeleteCatalogueItem, ServiceForm } from "./service-form";

type SearchParams = Promise<{
  category?: string;
  service?: string;
  saved?: string;
  expanded?: string;
  deleted?: string;
}>;

const currency = new Intl.NumberFormat("en-GH", {
  style: "currency",
  currency: "GHS",
  currencyDisplay: "code",
});

function Status({ active }: { active: boolean }) {
  return (
    <Badge
      variant="secondary"
      className={
        active
          ? "bg-status-success-bg text-status-success-fg"
          : "bg-status-neutral-bg text-status-neutral-fg"
      }
    >
      {active ? "Active" : "Inactive"}
    </Badge>
  );
}

async function Catalogue({ searchParams }: { searchParams: SearchParams }) {
  const [{ categories, services, branches, settings }, params] = await Promise.all([
    getCatalogue(),
    searchParams,
  ]);
  if (params.category || params.service) {
    const editingService = Boolean(params.service);
    const target = params.service ?? params.category;
    const service = services.find((item) => item.id === params.service);
    const initial = editingService
      ? service
      : categories.find((item) => item.id === params.category);
    if (!initial && target !== "new") notFound();
    const kind = editingService ? "service" : "category";
    const id = initial?.id ?? randomUUID();
    const overrides = new Map(
      settings.filter((row) => row.serviceId === id).map((row) => [row.branchId, row]),
    );
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <PageHeader title={(initial ? "Edit " : "Add ") + kind} />
        {editingService && !categories.length ? (
          <Button asChild>
            <Link href="/services?category=new">Add a category first</Link>
          </Button>
        ) : (
          <ServiceForm
            key={id}
            id={id}
            kind={kind}
            initial={initial}
            takenCodes={
              editingService && !service?.code
                ? services.flatMap(({ code }) => (code ? [code] : []))
                : []
            }
            categories={
              editingService ? categories.map(({ id, name, active }) => ({ id, name, active })) : []
            }
            branches={
              editingService
                ? branches.map((branch) => ({
                    ...branch,
                    available: overrides.get(branch.id)?.available ?? true,
                    pricePesewas: overrides.get(branch.id)?.pricePesewas ?? null,
                  }))
                : []
            }
          />
        )}
      </div>
    );
  }

  const grouped = new Map(categories.map(({ id }) => [id, [] as typeof services]));
  for (const service of services) grouped.get(service.categoryId)?.push(service);
  const exceptions = new Map<string, number>();
  for (const { serviceId } of settings)
    exceptions.set(serviceId, (exceptions.get(serviceId) ?? 0) + 1);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Services"
        actions={
          <div className="flex flex-wrap gap-3">
            <Button
              asChild
              variant={categories.length ? "outline" : "default"}
              className="min-h-11"
            >
              <Link href="/services?category=new">Add category</Link>
            </Button>
            {categories.length > 0 && (
              <Button asChild className="min-h-11">
                <Link href="/services?service=new">Add service</Link>
              </Button>
            )}
          </div>
        }
      />
      {(params.saved === "service" ||
        params.saved === "category" ||
        params.deleted === "service" ||
        params.deleted === "category") && (
        <p
          role="status"
          className="bg-status-success-bg text-status-success-fg rounded-md px-4 py-3 text-sm"
        >
          {params.deleted === "category"
            ? "Category deleted."
            : params.deleted === "service"
              ? "Service deleted."
              : params.saved === "service"
                ? "Service saved."
                : "Category saved."}
        </p>
      )}
      {!categories.length && (
        <p className="text-muted-foreground text-sm">
          Add a category to start listing services and setting branch prices.
        </p>
      )}
      {categories.map((category) => {
        const items = grouped.get(category.id) ?? [];
        return (
          <section
            key={category.id}
            className="bg-card text-card-foreground border-border relative rounded-lg border"
          >
            <div className="absolute top-3 right-2 flex items-center gap-1 sm:right-4">
              <Button asChild variant="ghost" size="icon" className="size-11" title="Edit category">
                <Link
                  href={"/services?category=" + category.id}
                  aria-label={`Edit category ${category.name}`}
                >
                  <Pencil aria-hidden="true" />
                </Link>
              </Button>
              <DeleteCatalogueItem
                id={category.id}
                name={category.name}
                version={category.updatedAt.toISOString()}
                serviceVersions={Object.fromEntries(
                  items.map((item) => [item.id, item.updatedAt.toISOString()]),
                )}
              />
            </div>
            <details
              name="service-categories"
              open={params.expanded === category.id}
              className="group divide-border open:divide-y"
            >
              <summary className="hover:bg-muted focus-visible:ring-ring flex min-h-17 cursor-pointer list-none items-center rounded-lg py-3 pr-28 pl-4 focus-visible:ring-2 focus-visible:ring-offset-2 sm:pr-30 sm:pl-6 [&::-webkit-details-marker]:hidden">
                <h2 className="flex min-w-0 items-center gap-3">
                  <ChevronRight
                    aria-hidden="true"
                    className="text-muted-foreground size-5 shrink-0 group-open:rotate-90"
                  />
                  <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-lg font-semibold wrap-anywhere">{category.name}</span>
                    <Status active={category.active} />
                    <span className="text-muted-foreground text-sm whitespace-nowrap tabular-nums">
                      {items.length} {items.length === 1 ? "service" : "services"}
                    </span>
                  </span>
                </h2>
              </summary>
              {!category.active && (
                <p className="text-muted-foreground px-4 py-3 text-sm sm:px-6">
                  This category hides all its services from the POS.
                </p>
              )}
              {!items.length && (
                <p className="text-muted-foreground p-4 text-sm sm:px-6">
                  No services in this category yet.
                </p>
              )}
              {items.map((item) => {
                const count = exceptions.get(item.id) ?? 0;
                const label = item.code ? `${item.name} (${item.code})` : item.name;
                return (
                  <div
                    key={item.id}
                    className="grid grid-cols-[auto_1fr_auto] items-center gap-3 p-4 text-sm sm:grid-cols-[auto_1fr_auto_auto] sm:gap-5 sm:px-6"
                  >
                    <span className="bg-muted text-muted-foreground flex size-12 items-center justify-center overflow-hidden rounded-md">
                      {item.pictureUrl ? (
                        <Image
                          src={item.pictureUrl}
                          width={48}
                          height={48}
                          unoptimized
                          alt=""
                          className="size-full object-cover"
                        />
                      ) : (
                        <Scissors aria-hidden="true" className="size-5" />
                      )}
                    </span>
                    <div className="min-w-0 space-y-1 wrap-anywhere">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-medium">{label}</h3>
                        <Status active={item.active} />
                      </div>
                      {item.description && (
                        <p className="text-muted-foreground">{item.description}</p>
                      )}
                      <p className="text-muted-foreground">
                        {count
                          ? count + (count === 1 ? " branch exception" : " branch exceptions")
                          : "All branches"}
                      </p>
                    </div>
                    <span className="col-span-2 row-start-2 text-right font-medium tabular-nums sm:col-span-1 sm:row-auto">
                      {currency.format(item.pricePesewas / 100)}
                    </span>
                    <div className="col-start-3 row-start-1 flex items-center gap-1 sm:col-start-4">
                      <Button
                        asChild
                        variant="ghost"
                        size="icon"
                        className="size-11"
                        title="Edit service"
                      >
                        <Link
                          href={"/services?service=" + item.id}
                          aria-label={`Edit service ${label}`}
                        >
                          <Pencil aria-hidden="true" />
                        </Link>
                      </Button>
                      <DeleteCatalogueItem
                        id={item.id}
                        name={label}
                        version={item.updatedAt.toISOString()}
                      />
                    </div>
                  </div>
                );
              })}
            </details>
          </section>
        );
      })}
    </div>
  );
}

export default function ServicesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted-foreground p-6 text-sm">
          Loading services…
        </p>
      }
    >
      <Catalogue searchParams={searchParams} />
    </Suspense>
  );
}
