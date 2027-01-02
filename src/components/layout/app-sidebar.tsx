"use client";

import {
  Building2,
  Banknote,
  Cctv,
  ChartNoAxesCombined,
  ClipboardList,
  Clock,
  FileMinus,
  LayoutDashboard,
  ListChecks,
  ReceiptText,
  ShoppingCart,
  Users,
  Wallet,
} from "lucide-react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { AppNavigationLink } from "./app-navigation-link";

const destinations = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/pos", label: "POS", icon: ShoppingCart },
  { href: "/transactions", label: "Transactions", icon: ReceiptText },
  { href: "/expenses", label: "Expenses", icon: Wallet },
  { href: "/performance", label: "My performance", icon: ChartNoAxesCombined },
  { href: "/earnings", label: "My Earnings", icon: Banknote },
  { href: "/services", label: "Services", icon: ListChecks, ownerOnly: true },
  { href: "/attendance", label: "Attendance", icon: Clock },
  { href: "/deductions", label: "Deductions", icon: FileMinus },
  { href: "/branches", label: "Branches", icon: Building2, ownerOnly: true },
  { href: "/workers", label: "Staff", icon: Users },
  { href: "/payroll", label: "Payroll", icon: Banknote, ownerOnly: true },
  { href: "/audit-logs", label: "Audit logs", icon: ClipboardList, ownerOnly: true },
  { href: "/cameras", label: "Live Cameras", icon: Cctv, ownerOnly: true },
] as const;

export function AppSidebar({
  isSuperAdmin,
  canViewStaff,
  canUsePos,
  canManageExpenses,
  canViewPerformance,
}: {
  isSuperAdmin: boolean;
  canViewStaff: boolean;
  canUsePos: boolean;
  canManageExpenses: boolean;
  canViewPerformance: boolean;
}) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-sidebar-border min-h-16 justify-center border-b pr-14 md:pr-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="EDDGIMA Hair Studios">
              <AppNavigationLink
                href="/dashboard"
                aria-label="EDDGIMA Hair Studios dashboard"
                onNavigate={() => setOpenMobile(false)}
              >
                <Image
                  src="/images/logo.png"
                  alt=""
                  width={24}
                  height={24}
                  className="shrink-0 rounded-sm group-data-[collapsible=icon]:size-4"
                />
                <span translate="no" className="group-data-[collapsible=icon]:hidden">
                  EDDGIMA Hair Studios
                </span>
              </AppNavigationLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="overscroll-contain">
        <SidebarGroup>
          <nav aria-label="Main navigation">
            <SidebarMenu>
              {destinations.map((destination) => {
                if ("ownerOnly" in destination && !isSuperAdmin) return null;
                if (destination.href === "/earnings" && isSuperAdmin) return null;
                const staff = destination.href === "/workers";
                if (staff && !canViewStaff) return null;
                if (destination.href === "/pos" && !canUsePos) return null;
                if (destination.href === "/expenses" && !canManageExpenses) return null;
                if (destination.href === "/performance" && !canViewPerformance) return null;
                const { label, icon: Icon } = destination;
                const href = staff && !isSuperAdmin ? "/barbers" : destination.href;
                const current = pathname === href;
                const active =
                  current || pathname.startsWith(`${href}/`) || (staff && pathname === "/barbers");

                return (
                  <SidebarMenuItem key={href}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      tooltip={label}
                      className="min-h-11 touch-manipulation"
                    >
                      <AppNavigationLink
                        href={href}
                        aria-label={label}
                        aria-current={current ? "page" : active ? "location" : undefined}
                        onNavigate={() => setOpenMobile(false)}
                      >
                        <Icon aria-hidden="true" />
                        <span className="group-data-[collapsible=icon]:hidden">{label}</span>
                      </AppNavigationLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
