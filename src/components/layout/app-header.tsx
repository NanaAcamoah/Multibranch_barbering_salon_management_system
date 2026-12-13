"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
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
  const sectionHref = workers ? "/workers" : "/branches";
  const sectionLabel = attendance ? "Attendance" : workers ? "Workers" : "Branches";
  const detail = pathname.startsWith(`${sectionHref}/`);
  const detailLabel = workers
    ? pathname === "/workers/new"
      ? "Enroll worker"
      : pathname.endsWith("/edit")
        ? "Edit worker"
        : "Worker details"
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
  roleLabel,
  accountMenu,
}: {
  roleLabel: string;
  accountMenu: ReactNode;
}) {
  const { isMobile, open, openMobile } = useSidebar();

  return (
    <header className="bg-card border-border sticky top-0 z-20 border-b">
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
          <ThemeToggle />
          {accountMenu}
        </div>
      </div>
    </header>
  );
}
