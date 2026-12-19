"use client";

import { useState, useTransition } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import type { Replacement } from "@/server/services/transactions";
import { submitCorrection } from "./actions";
import { money } from "./transaction-display";

type Item = Replacement["items"][number];

export function CorrectionForm({
  id,
  reference,
  items,
  available,
}: {
  id: string;
  reference: string;
  items: Item[];
  available?: Omit<Item, "quantity">[];
}) {
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const services = [...items, ...(available ?? []).map((service) => ({ ...service, quantity: 0 }))];
  const updated = services
    .map((item) => ({ ...item, quantity: Number(quantities[item.serviceId] ?? item.quantity) }))
    .filter((item) => item.quantity > 0);
  const totalPesewas = updated.reduce((sum, item) => sum + item.pricePesewas * item.quantity, 0);
  const valid =
    updated.length > 0 &&
    Number.isSafeInteger(totalPesewas) &&
    updated.every((item) => Number.isInteger(item.quantity) && item.quantity <= 2147483647);
  const dirty = services.some(
    (item) => Number(quantities[item.serviceId] ?? item.quantity) !== item.quantity,
  );
  const action = editing ? "Replace sale" : "Void sale";
  function confirm() {
    if (pending) return;
    const explanation = reason.trim();
    if (!explanation) {
      setError("Enter a reason for this change.");
      return;
    }
    setError("");
    startTransition(async () => {
      try {
        const result = await submitCorrection(
          id,
          explanation,
          editing ? { kind: "replace", quote: { items: updated, totalPesewas } } : { kind: "void" },
        );
        if ("error" in result) {
          setError(result.error);
          if (result.refresh) setOpen(false);
        } else setOpen(false);
      } catch {
        setError("Could not confirm this change. Check the transaction before trying again.");
      }
    });
  }
  return (
    <section className="space-y-4">
      {editing ? (
        <form
          data-unsaved-changes={dirty || undefined}
          className="space-y-4"
          onSubmit={(event) => event.preventDefault()}
        >
          <h2 className="font-semibold">Correct services</h2>
          <p className="text-muted-foreground text-sm">
            Set a quantity to zero to remove a service. Original services keep their price. Added
            services use today’s branch price.
          </p>
          {services.map((item, index) => (
            <div key={item.serviceId} className="space-y-2">
              {index === items.length ? <h3 className="pt-2 font-semibold">Add services</h3> : null}
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor={item.serviceId} className="min-w-0 flex-wrap wrap-anywhere">
                  {item.serviceName}{" "}
                  <span className="text-muted-foreground tabular-nums">
                    {money(item.pricePesewas)} each
                  </span>
                  <span className="sr-only">Quantity</span>
                </Label>
                <Input
                  type="number"
                  inputMode="numeric"
                  autoComplete="off"
                  name={item.serviceId}
                  min={0}
                  max={2147483647}
                  step={1}
                  id={item.serviceId}
                  className="h-11 w-24 shrink-0 tabular-nums"
                  value={quantities[item.serviceId] ?? item.quantity}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (/^\d*$/.test(value))
                      setQuantities((previous) => ({ ...previous, [item.serviceId]: value }));
                  }}
                />
              </div>
            </div>
          ))}
          {valid ? (
            <p className="font-semibold tabular-nums">New total {money(totalPesewas)}</p>
          ) : (
            <p role="alert" className="text-destructive text-sm">
              Choose at least one service with a valid whole quantity.
            </p>
          )}
        </form>
      ) : null}
      {!open && error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {available ? (
          <Button
            type="button"
            className="min-h-11"
            variant="outline"
            onClick={() => {
              if (editing && dirty && !window.confirm("Discard your changes to this sale?")) return;
              setEditing(!editing);
              setError("");
              setQuantities({});
              setReason("");
            }}
          >
            {editing ? "Cancel changes" : "Correct sale"}
          </Button>
        ) : null}
        <AlertDialog
          open={open}
          onOpenChange={(next) => {
            if (!pending) {
              setOpen(next);
              setError("");
            }
          }}
        >
          <AlertDialogTrigger asChild>
            <Button
              className="min-h-11"
              variant={editing ? "default" : "destructive"}
              disabled={editing && (!dirty || !valid)}
            >
              {editing ? "Review replacement" : action}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
            <AlertDialogHeader>
              <AlertDialogTitle>
                {editing ? "Replace" : "Void"} {reference}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                {editing
                  ? "The original sale will be voided. The replacement keeps the same barber, branch and service time."
                  : "This sale will stay in history and be excluded from service counts and revenue. This cannot be undone."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {editing ? (
              <div className="text-sm tabular-nums">
                {updated.map((item) => (
                  <p key={item.serviceId} className="wrap-anywhere">
                    {item.quantity} × {item.serviceName} at {money(item.pricePesewas)}
                  </p>
                ))}
                <p className="mt-2 font-semibold">New total {money(totalPesewas)}</p>
              </div>
            ) : null}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                confirm();
              }}
              className="space-y-4"
            >
              <Label htmlFor="reason">Reason (required)</Label>
              <Textarea
                name="reason"
                id="reason"
                required
                maxLength={500}
                value={reason}
                disabled={pending}
                onChange={(event) => setReason(event.target.value)}
              />
              {error ? (
                <p role="alert" className="text-destructive text-sm">
                  {error}
                </p>
              ) : null}
              <AlertDialogFooter>
                <AlertDialogCancel type="button" disabled={pending}>
                  Cancel
                </AlertDialogCancel>
                <Button variant="destructive" type="submit" disabled={pending}>
                  {pending ? "Saving…" : action}
                </Button>
              </AlertDialogFooter>
            </form>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </section>
  );
}
