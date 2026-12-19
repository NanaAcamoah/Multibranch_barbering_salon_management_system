"use client";

import {
  Building2,
  ChartNoAxesCombined,
  Clock,
  FileMinus,
  LayoutDashboard,
  ListChecks,
  ReceiptText,
  Scissors,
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
  { href: "/services", label: "Services", icon: ListChecks, ownerOnly: true },
  { href: "/attendance", label: "Attendance", icon: Clock },
  { href: "/deductions", label: "Deductions", icon: FileMinus },
  { href: "/branches", label: "Branches", icon: Building2, ownerOnly: true },
  { href: "/workers", label: "Workers", icon: Users, ownerOnly: true },
  { href: "/barbers", label: "Barbers", icon: Scissors },
] as const;

export function AppSidebar({
  isSuperAdmin,
  canViewBarbers,
  canUsePos,
  canManageExpenses,
  canViewPerformance,
}: {
  isSuperAdmin: boolean;
  canViewBarbers: boolean;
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
                if (destination.href === "/barbers" && !canViewBarbers) return null;
                if (destination.href === "/pos" && !canUsePos) return null;
                if (destination.href === "/expenses" && !canManageExpenses) return null;
                if (destination.href === "/performance" && !canViewPerformance) return null;
                const { href, label, icon: Icon } = destination;
                const current = pathname === href;
                const active = current || pathname.startsWith(`${href}/`);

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
