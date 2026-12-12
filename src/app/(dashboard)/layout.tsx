import { UserButton } from "@clerk/nextjs";
import { cookies } from "next/headers";
import { type ReactNode, Suspense } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { getWorkerPictureUrl } from "@/server/services/worker-pictures";

const roleLabels = {
  SUPER_ADMIN: "Super Admin",
  MANAGER: "Branch Manager",
  BARBER: "Barber",
  CASHIER: "Cashier",
};

async function DashboardShell({ children }: { children: ReactNode }) {
  const [{ role, pictureKey }, cookieStore] = await Promise.all([requireActiveUser(), cookies()]);
  const pictureUrl = pictureKey ? await getWorkerPictureUrl(pictureKey) : undefined;

  return (
    <SidebarProvider defaultOpen={cookieStore.get("sidebar_state")?.value !== "false"}>
      <a
        href="#dashboard-content"
        className="bg-primary text-primary-foreground sr-only rounded-md px-3 py-2 focus-visible:not-sr-only focus-visible:absolute focus-visible:top-3 focus-visible:left-3 focus-visible:z-50"
      >
        Skip to main content
      </a>
      <TooltipProvider>
        <AppSidebar isSuperAdmin={role === "SUPER_ADMIN"} />
      </TooltipProvider>
      <div className="bg-background flex min-w-0 flex-1 flex-col">
        <AppHeader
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
          className="mx-auto w-full max-w-screen-2xl scroll-mt-16 px-4 py-8 sm:px-6 lg:px-10 lg:py-10"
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
