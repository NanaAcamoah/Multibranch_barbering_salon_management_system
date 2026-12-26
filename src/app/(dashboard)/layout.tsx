import { UserButton } from "@clerk/nextjs";
import { cookies } from "next/headers";
import { type ReactNode, Suspense } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { PayrollBell } from "@/components/layout/payroll-bell";
import { listPayrollNotifications } from "@/server/services/payroll";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { LiveUpdates } from "@/components/layout/live-updates";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { getBranchContext } from "@/server/services/branches";
import { liveChannels, liveConfigured } from "@/server/services/realtime";
import { getWorkerPictureUrl } from "@/server/services/worker-pictures";

async function Notifications() {
  return <PayrollBell initial={await listPayrollNotifications()} />;
}

const roleLabels = {
  SUPER_ADMIN: "Super Admin",
  MANAGER: "Branch Manager",
  BARBER: "Barber",
  CASHIER: "Cashier",
};

async function DashboardShell({ children }: { children: ReactNode }) {
  const [account, cookieStore, { options, selected, owner }] = await Promise.all([
    requireActiveUser(),
    cookies(),
    getBranchContext(),
  ]);
  const { role, pictureKey, canViewPerformance } = account;
  const pictureUrl = pictureKey ? await getWorkerPictureUrl(pictureKey) : undefined;

  return (
    <SidebarProvider defaultOpen={cookieStore.get("sidebar_state")?.value !== "false"}>
      <LiveUpdates channels={liveConfigured() ? liveChannels(account, options) : []} />
      <a
        href="#dashboard-content"
        className="bg-primary text-primary-foreground sr-only rounded-md px-3 py-2 focus-visible:not-sr-only focus-visible:absolute focus-visible:top-3 focus-visible:left-3 focus-visible:z-50"
      >
        Skip to main content
      </a>
      <TooltipProvider>
        <AppSidebar
          isSuperAdmin={owner}
          canViewStaff={owner || role === "MANAGER"}
          canUsePos={role !== "BARBER"}
          canManageExpenses={owner || role === "MANAGER" || role === "CASHIER"}
          canViewPerformance={canViewPerformance}
        />
      </TooltipProvider>
      <div className="bg-background flex min-w-0 flex-1 flex-col">
        <AppHeader
          notifications={
            <Suspense fallback={<span className="size-11" />}>
              <Notifications />
            </Suspense>
          }
          branches={options}
          selectedBranch={selected?.id}
          owner={owner}
          canSwitch={role !== "CASHIER"}
          roleLabel={roleLabels[role]}
          accountMenu={
            <UserButton
              appearance={
                pictureUrl
                  ? {
                      elements: {
                        userButtonAvatarBox: {
                          position: "relative",
                          "&::after": {
                            content: '""',
                            position: "absolute",
                            inset: 0,
                            borderRadius: "inherit",
                            backgroundImage: `url(${JSON.stringify(pictureUrl)})`,
                            backgroundPosition: "center",
                            backgroundSize: "cover",
                            pointerEvents: "none",
                          },
                        },
                      },
                    }
                  : undefined
              }
            />
          }
        />
        <main
          id="dashboard-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-screen-2xl scroll-mt-32 px-4 py-8 peer-data-[switching=true]:hidden sm:px-6 lg:px-10 lg:py-10"
        >
          {children}
        </main>
      </div>
    </SidebarProvider>
  );
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted-foreground p-6 text-sm">
          Loading workspace…
        </p>
      }
    >
      <DashboardShell>{children}</DashboardShell>
    </Suspense>
  );
}
