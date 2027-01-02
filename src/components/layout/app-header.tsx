"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useState, useTransition } from "react";
import { switchBranch } from "@/app/(dashboard)/branches/actions";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { AppNavigationLink } from "./app-navigation-link";
import { ThemeToggle } from "./theme-toggle";

function AppBreadcrumbs() {
  const pathname = usePathname();
  const dashboard = pathname === "/dashboard";
  const workers = pathname === "/workers" || pathname.startsWith("/workers/");
  const attendance = pathname === "/attendance";
  const transactions = pathname === "/transactions" || pathname.startsWith("/transactions/");
  const sectionHref = transactions ? "/transactions" : workers ? "/workers" : "/branches";
  const sectionLabel =
    pathname === "/audit-logs"
      ? "Audit logs"
      : pathname === "/expenses"
        ? "Expenses"
        : pathname === "/performance"
          ? "My performance"
          : transactions
            ? "Transactions"
            : workers || pathname === "/barbers"
              ? "Staff"
              : attendance
                ? "Attendance"
                : pathname === "/services"
                  ? "Services"
                  : pathname === "/pos"
                    ? "POS"
                    : pathname === "/deductions"
                      ? "Deductions"
                      : pathname === "/payroll"
                        ? "Payroll"
                        : pathname === "/earnings"
                          ? "My Earnings"
                          : pathname === "/cameras"
                            ? "Live Cameras"
                            : "Branches";
  const detail = pathname.startsWith(`${sectionHref}/`);
  const detailLabel = transactions
    ? "Transaction details"
    : workers
      ? pathname === "/workers/new"
        ? "Enroll staff"
        : pathname.endsWith("/edit")
          ? "Edit staff member"
          : "Staff details"
      : pathname === "/branches/new"
        ? "Add branch"
        : "Edit branch";

  return (
    <Breadcrumb>
      <BreadcrumbList>
        {dashboard ? (
          <BreadcrumbItem>
            <BreadcrumbPage>Dashboard</BreadcrumbPage>
          </BreadcrumbItem>
        ) : (
          <>
            <BreadcrumbItem className="hidden sm:inline-flex">
              <BreadcrumbLink asChild>
                <AppNavigationLink href="/dashboard">Dashboard</AppNavigationLink>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator className="hidden sm:block" />
            {detail ? (
              <>
                <BreadcrumbItem>
                  <BreadcrumbLink asChild>
                    <AppNavigationLink href={sectionHref}>{sectionLabel}</AppNavigationLink>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>{detailLabel}</BreadcrumbPage>
                </BreadcrumbItem>
              </>
            ) : (
              <BreadcrumbItem>
                <BreadcrumbPage>{sectionLabel}</BreadcrumbPage>
              </BreadcrumbItem>
            )}
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

export function AppHeader({
  branches,
  selectedBranch,
  owner,
  canSwitch,
  roleLabel,
  accountMenu,
  notifications,
}: {
  branches: { id: string; name: string; code: string; status: "ACTIVE" | "INACTIVE" }[];
  selectedBranch?: string;
  owner: boolean;
  canSwitch: boolean;
  roleLabel: string;
  accountMenu: ReactNode;
  notifications: ReactNode;
}) {
  const { isMobile, open, openMobile } = useSidebar();
  const pathname = usePathname();
  const showBranch = ["/dashboard", "/barbers", "/attendance", "/pos", "/expenses"].includes(
    pathname,
  );
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function changeBranch(id: string) {
    if (
      (pathname === "/pos" || pathname === "/expenses") &&
      document.querySelector("form[data-unsaved-changes]") &&
      !window.confirm(
        pathname === "/pos"
          ? "Discard the current sale and switch branches?"
          : "Discard your unsaved changes and switch branches?",
      )
    )
      return;
    setError(undefined);
    startTransition(async () => {
      try {
        setError(await switchBranch(id));
      } catch {
        setError("Could not switch branches. Try again.");
      }
    });
  }

  return (
    <header
      data-switching={pending}
      className="peer bg-card border-border sticky top-0 z-20 border-b"
    >
      <div className="mx-auto flex min-h-16 w-full max-w-screen-2xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <SidebarTrigger
            className="size-11 touch-manipulation"
            aria-expanded={isMobile ? openMobile : open}
          />
          <AppBreadcrumbs />
        </div>
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <span className="text-muted-foreground hidden text-sm sm:inline">{roleLabel}</span>
          {notifications}
          <ThemeToggle />
          {accountMenu}
        </div>
      </div>
      {showBranch && (
        <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center gap-3 px-4 pb-3 text-sm sm:px-6 lg:px-10">
          {canSwitch && branches.length > (owner ? 0 : 1) ? (
            <>
              <Label htmlFor="working-branch">Branch</Label>
              <Select
                value={selectedBranch ?? "all"}
                onValueChange={changeBranch}
                disabled={pending}
              >
                <SelectTrigger id="working-branch" className="min-h-11 min-w-0 flex-1 sm:max-w-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {owner && <SelectItem value="all">All branches</SelectItem>}
                  {branches.map(({ id, name, code, status }) => (
                    <SelectItem key={id} value={id}>
                      {name} ({code}){status === "INACTIVE" ? " · Inactive" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          ) : (
            <span className="text-muted-foreground wrap-anywhere">
              {branches[0]
                ? `${branches[0].name} (${branches[0].code})`
                : owner
                  ? "No branches yet"
                  : "No active branch assignment"}
            </span>
          )}
          {pending && <span role="status">Switching branch…</span>}
          {error && (
            <span role="alert" className="text-destructive">
              {error}
            </span>
          )}
        </div>
      )}
    </header>
  );
}
