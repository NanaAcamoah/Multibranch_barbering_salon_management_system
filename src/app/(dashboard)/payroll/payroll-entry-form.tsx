"use client";

import { startTransition, useActionState, useState } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Choice, PayInput } from "../workers/compensation-fields";
import { decimalText, frequencies } from "../workers/compensation";
import { readPayrollEntry, repaymentPlans, repaymentLabel } from "./repayment";
import { recordPayrollEntry } from "./actions";

export function PayrollEntryForm({
  kind,
  workers,
  today,
  nextId,
}: {
  kind: "bonus" | "advance";
  workers: { id: string; label: string; start: string }[];
  today: string;
  nextId: string;
}) {
  const bonus = kind === "bonus";
  const [submissionId] = useState(nextId);
  const [workerId, setWorkerId] = useState("");
  const [date, setDate] = useState(today);
  const [plan, setPlan] = useState("FULL");
  const [frequency, setFrequency] = useState("WEEKLY");
  const [dirty, setDirty] = useState(false);
  const [warning, setWarning] = useState("");
  const [review, setReview] = useState<FormData>();
  const [state, submit, pending] = useActionState(
    async (_: { error: string }, data: FormData) => recordPayrollEntry(kind, data),
    { error: "" },
  );
  const worker = workers.find((w) => w.id === workerId);
  const preview = review && readPayrollEntry(review, kind, today);
  return (
    <>
      <form
        data-unsaved-changes={dirty || pending ? "" : undefined}
        onChange={() => setDirty(true)}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          data.set("workerId", workerId);
          data.set("submissionId", submissionId);
          data.set("plan", plan);
          data.set("frequency", frequency);
          const entry = readPayrollEntry(data, kind, today);
          const error =
            typeof entry === "string"
              ? entry
              : !worker || entry.date < worker.start
                ? "Choose a date within the worker’s compensation history."
                : "";
          setWarning(error);
          if (!error) setReview(data);
        }}
      >
        <fieldset disabled={pending} className="grid min-w-0 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Choice
              name="workerId"
              label="Staff member"
              value={workerId}
              onChange={setWorkerId}
              options={Object.fromEntries(workers.map((w) => [w.id, w.label]))}
            />
          </div>
          <PayInput name="amount" label={bonus ? "Bonus (GHS)" : "Principal (GHS)"} />
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="entry-date">{bonus ? "Bonus date (payday)" : "Issue date"}</Label>
            <Input
              className="min-h-11"
              name="date"
              id="entry-date"
              type="date"
              required
              min={worker?.start}
              max={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          {bonus ? (
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="reason">Reason for bonus</Label>
              <Textarea name="reason" id="reason" maxLength={500} required />
            </div>
          ) : (
            <>
              <Choice
                name="plan"
                label="Repayment plan"
                value={plan}
                options={repaymentPlans}
                onChange={setPlan}
              />
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="start">First repayment date</Label>
                <Input
                  className="min-h-11"
                  id="start"
                  name="start"
                  required
                  min={date}
                  defaultValue={today}
                  type="date"
                />
              </div>
              {plan !== "FULL" && (
                <Choice
                  name="frequency"
                  label="Frequency"
                  value={frequency}
                  options={frequencies}
                  onChange={setFrequency}
                />
              )}
              {plan === "EQUAL" && (
                <div className="grid gap-2">
                  <Label htmlFor="instalments">Number of instalments</Label>
                  <Input
                    className="min-h-11"
                    id="instalments"
                    name="instalments"
                    type="number"
                    inputMode="numeric"
                    min={2}
                    required
                  />
                </div>
              )}
              {plan === "CUSTOM" && <PayInput name="custom" label="Amount per instalment (GHS)" />}
            </>
          )}
          {(warning || state.error) && (
            <p role="alert" className="text-destructive sm:col-span-2">
              {warning || state.error}
            </p>
          )}
          <Button className="min-h-11 justify-self-start sm:col-span-2" type="submit">
            {pending ? "Saving…" : bonus ? "Review bonus" : "Review advance"}
          </Button>
        </fieldset>
      </form>
      {worker && preview && typeof preview !== "string" && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) setReview(undefined);
          }}
        >
          <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
            <AlertDialogHeader>
              <AlertDialogTitle>{bonus ? "Award bonus?" : "Record advance?"}</AlertDialogTitle>
              <AlertDialogDescription className="wrap-anywhere">
                {worker.label} · GHS {decimalText(preview.amount)} · {preview.date}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {preview.kind === "bonus" ? (
              <div className="space-y-2 text-sm">
                <p className="wrap-anywhere">{preview.reason}</p>
                <p>This adds to gross earnings and shares the payday recovery limit.</p>
              </div>
            ) : (
              <div className="space-y-2 text-sm">
                <p>
                  {repaymentLabel(preview)} starting {preview.start}.
                </p>
                <p>
                  No interest or money transfer. Repayments apply on payroll approval. Unpaid
                  amounts carry forward.
                </p>
              </div>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel>Go back</AlertDialogCancel>
              <Button
                disabled={pending}
                onClick={() => {
                  if (review) {
                    setReview(undefined);
                    startTransition(() => submit(review));
                  }
                }}
              >
                {bonus ? "Award bonus" : "Record advance"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
