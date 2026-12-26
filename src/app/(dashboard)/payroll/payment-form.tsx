"use client";

import { startTransition, useActionState, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Choice } from "../workers/compensation-fields";
import { savePayment } from "./actions";
import { paymentMethods, type PaymentAction } from "./payment-options";

type Recipient = { id: string; label: string; balance: string; version: string };
type Original = {
  id: string;
  method: keyof typeof paymentMethods;
  date: string;
  reference: string | null;
  notes: string | null;
  amount: string;
};

export function PaymentForm({
  nextId,
  workers,
  today,
  options,
  original,
}: {
  nextId: string;
  workers: Recipient[];
  today: string;
  options: Partial<Record<PaymentAction, string>>;
  original?: Original;
}) {
  const key = useId();
  const [submissionId] = useState(nextId);
  const [dirty, setDirty] = useState(false);
  const [action, setAction] = useState(Object.keys(options)[0] as PaymentAction);
  const [method, setMethod] = useState<string>(original?.method ?? "CASH");
  const single = workers.length === 1;
  const [selected, setSelected] = useState<string[]>(single ? [workers[0].id] : []);
  const [review, setReview] = useState<FormData>();
  const [warning, setWarning] = useState("");
  const [state, submit, pending] = useActionState(
    async (_: { error: string; done: boolean }, data: FormData) => {
      const result = await savePayment(data);
      return { ...result, done: !result.error };
    },
    { error: "", done: false },
  );
  const recording = action === "RECORD" || action === "REPLACED";
  const reason = action !== "RECEIVED" && action !== "RECORD";
  if (state.done)
    return (
      <p role="status" className="text-positive">
        Payment history updated.
      </p>
    );
  return (
    <>
      <form
        className="space-y-4"
        data-unsaved-changes={dirty || review || pending ? "" : undefined}
        onChange={() => setDirty(true)}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          data.set("action", action);
          if (original) data.set("id", original.id);
          if (recording) {
            if (!selected.length) {
              setWarning("Choose at least one staff member.");
              return;
            }
            data.set("submissionId", submissionId);
            data.set("method", method);
            for (const worker of workers.filter((w) => selected.includes(w.id))) {
              const amount = String(data.get("amount-" + worker.id));
              if (!/^\d{1,17}([.]\d{1,2})?$/.test(amount) || !/[1-9]/.test(amount)) {
                setWarning("Enter a positive amount with up to two decimal places.");
                return;
              }
              data.append("worker", worker.id);
              data.set("version-" + worker.id, worker.version);
            }
          }
          setWarning("");
          setReview(data);
        }}
      >
        <fieldset disabled={pending} className="grid min-w-0 gap-4">
          {Object.keys(options).length > 1 && (
            <Choice
              name={key + "-action"}
              label="Action"
              options={options}
              value={action}
              onChange={(v) => setAction(v as PaymentAction)}
            />
          )}
          {recording && (
            <>
              <div className="grid gap-3">
                {!single && (
                  <p className="text-muted-foreground">
                    Choose the staff paid. Each amount starts at the approved balance.
                  </p>
                )}
                {workers.map((w) => {
                  const checked = selected.includes(w.id);
                  return (
                    <div
                      key={w.id}
                      className="border-border grid min-w-0 items-center gap-2 border-b pb-3 sm:grid-cols-2"
                    >
                      <label className="flex min-h-11 items-center gap-2 wrap-anywhere">
                        {!single && (
                          <input
                            type="checkbox"
                            className="size-5 shrink-0"
                            checked={checked}
                            onChange={() =>
                              setSelected(
                                checked
                                  ? selected.filter((id) => id !== w.id)
                                  : [...selected, w.id],
                              )
                            }
                          />
                        )}
                        <span>
                          {w.label}
                          <span className="text-muted-foreground block">
                            Approved balance GHS {w.balance}
                          </span>
                        </span>
                      </label>
                      {checked && (
                        <div className="grid min-w-0 gap-2">
                          <Label htmlFor={key + w.id}>Amount (GHS)</Label>
                          <Input
                            id={key + w.id}
                            className="min-h-11 tabular-nums"
                            inputMode="decimal"
                            required
                            name={"amount-" + w.id}
                            defaultValue={original?.amount ?? w.balance}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Choice
                  name={key + "-method"}
                  label="Method"
                  options={paymentMethods}
                  value={method}
                  onChange={setMethod}
                />
                <div className="grid min-w-0 gap-2">
                  <Label htmlFor={key + "-date"}>Payment date</Label>
                  <Input
                    className="min-h-11"
                    id={key + "-date"}
                    name="date"
                    type="date"
                    defaultValue={original?.date ?? today}
                    max={today}
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={key + "-reference"}>Reference (optional)</Label>
                  <Input
                    className="min-h-11"
                    id={key + "-reference"}
                    name="reference"
                    maxLength={150}
                    defaultValue={original?.reference ?? ""}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={key + "-notes"}>Notes (optional)</Label>
                  <Textarea
                    id={key + "-notes"}
                    name="notes"
                    maxLength={500}
                    defaultValue={original?.notes ?? ""}
                  />
                </div>
              </div>
            </>
          )}
          {reason && (
            <div className="grid gap-2">
              <Label htmlFor={key + "-reason"}>Reason</Label>
              <Textarea id={key + "-reason"} name="reason" maxLength={500} required />
            </div>
          )}
          {warning || state.error ? (
            <p role="alert" className="text-destructive">
              {warning || state.error}
            </p>
          ) : null}
          <Button type="submit" className="min-h-11 justify-self-start">
            {pending ? "Saving…" : recording ? "Review payment" : options[action]}
          </Button>
        </fieldset>
      </form>
      {review && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) setReview(undefined);
          }}
        >
          <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
            <AlertDialogHeader>
              <AlertDialogTitle>{options[action]}?</AlertDialogTitle>
              <AlertDialogDescription>
                {recording
                  ? "This records an external payment against the oldest approved balances. No money will be transferred."
                  : action === "VOIDED"
                    ? "This reverses the payment and restores its allocations."
                    : action === "DISPUTED"
                      ? "The owner will review the dispute. The recorded balance stays unchanged."
                      : "This updates the payment history."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-2 text-sm wrap-anywhere">
              {original && (
                <p>
                  Original payment · {workers[0].label} · GHS {original.amount} · {original.date}
                </p>
              )}
              {recording && (
                <>
                  <p>
                    {paymentMethods[method as keyof typeof paymentMethods]} ·{" "}
                    {String(review.get("date"))}
                  </p>
                  {workers
                    .filter((w) => selected.includes(w.id))
                    .map((w) => (
                      <p className="font-medium" key={w.id}>
                        {w.label} · GHS {String(review.get("amount-" + w.id))}
                      </p>
                    ))}
                  {["reference", "notes"].map((k) =>
                    review.get(k) ? <p key={k}>{String(review.get(k))}</p> : null,
                  )}
                </>
              )}
              {reason && <p>{String(review.get("reason"))}</p>}
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Go back</AlertDialogCancel>
              <Button
                variant={action === "VOIDED" ? "destructive" : "default"}
                disabled={pending}
                onClick={() => {
                  setReview(undefined);
                  startTransition(() => submit(review));
                }}
              >
                Confirm
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
