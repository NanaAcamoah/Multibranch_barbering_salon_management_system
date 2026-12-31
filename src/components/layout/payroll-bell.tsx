"use client";

import { Bell } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "@/components/ui/sheet";
import { notificationPage } from "@/app/(dashboard)/payroll/actions";
import { AppNavigationLink } from "./app-navigation-link";

type Inbox = Awaited<ReturnType<typeof notificationPage>>;

export function PayrollBell({ initial }: { initial: Inbox }) {
  const router = useRouter();
  const request = useRef(0);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<{ page: number; data: Inbox }>();
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();
  const { items, hasNext, unread } = open && current ? current.data : initial;
  const page = current?.page ?? 1;
  function load(next: number, read?: string, destination?: string) {
    const id = ++request.current;
    setError(false);
    startTransition(async () => {
      try {
        const data = await notificationPage(next, read);
        // Ignore an earlier page load or a navigation dismissed with the sheet.
        if (id !== request.current) return;
        if (destination) {
          close();
          router.push(destination);
          return;
        }
        setCurrent({ page: next, data });
      } catch {
        if (id === request.current) setError(true);
      }
    });
  }
  function close() {
    request.current++;
    setOpen(false);
    setCurrent(undefined);
  }
  return (
    <Sheet
      open={open}
      onOpenChange={(value) => {
        if (!value) return close();
        setOpen(true);
        load(1);
      }}
    >
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="relative size-11"
          aria-label={"Notifications, " + unread + " unread"}
        >
          <Bell aria-hidden="true" className="size-5" />
          {unread > 0 && (
            <span className="bg-primary text-primary-foreground absolute top-0 right-0 min-w-5 rounded-full px-1 text-xs leading-5 font-semibold">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Notifications</SheetTitle>
          <SheetDescription>{unread} unread</SheetDescription>
          {unread > 0 && (
            <Button
              type="button"
              className="min-h-11 self-start"
              variant="outline"
              disabled={pending}
              onClick={() => load(page, "all")}
            >
              Mark all as read
            </Button>
          )}
        </SheetHeader>
        {error && (
          <p role="alert" className="text-destructive px-4 text-sm">
            Could not update notifications. Try again or reopen the list.
          </p>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 text-sm" aria-busy={pending} key={page}>
          {!items.length && <p className="text-muted-foreground py-4">No notifications yet.</p>}
          <ul className="divide-border divide-y">
            {items.map((n) => (
              <li key={n.id} className="py-3">
                <p className="text-muted-foreground text-xs">
                  {!n.readAt && <span className="text-primary font-semibold">Unread · </span>}
                  {n.createdAt.toLocaleString("en-GB", {
                    timeZone: "Africa/Accra",
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </p>
                <AppNavigationLink
                  href={n.href}
                  onNavigate={(event) => {
                    if (n.readAt) return close();
                    // Finish the read action before navigation can interrupt it.
                    event.preventDefault();
                    load(page, n.id, n.href);
                  }}
                  onClick={(event) => {
                    if (!n.readAt && (event.ctrlKey || event.metaKey || event.shiftKey))
                      load(page, n.id);
                  }}
                  onAuxClick={(event) => {
                    if (!n.readAt && event.button === 1) load(page, n.id);
                  }}
                  className="inline-flex min-h-11 items-center py-2 font-medium wrap-anywhere underline"
                >
                  {n.message}
                </AppNavigationLink>
                {!n.readAt && (
                  <div>
                    <Button
                      variant="ghost"
                      className="min-h-11"
                      type="button"
                      disabled={pending}
                      onClick={() => load(page, n.id)}
                    >
                      Mark as read
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
        {(page > 1 || hasNext) && (
          <nav
            aria-label="Notification history"
            className="border-border flex justify-between border-t p-4"
          >
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={pending || page === 1}
              onClick={() => load(page - 1)}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={pending || !hasNext}
              onClick={() => load(page + 1)}
            >
              Next
            </Button>
          </nav>
        )}
      </SheetContent>
    </Sheet>
  );
}
