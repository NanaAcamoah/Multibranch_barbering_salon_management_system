"use client";
import { startTransition, useActionState, useRef, useState } from "react";
import { AppNavigationLink } from "@/components/layout/app-navigation-link";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ChangeFields, Choice, PayInput, ScheduleFields } from "./compensation-fields";
import {
  decimalText,
  openingKinds,
  readOpeningBalance,
  readRateChange,
  readSettings,
  settingsLabel,
  type PaySettings,
} from "./compensation";

export function OpeningBalanceForm({
  firstAgreement,
  version,
  today,
  saved,
  saveAction,
}: {
  firstAgreement: string;
  version: string;
  today: string;
  saved: string[];
  saveAction: (data: FormData) => Promise<{ error: string }>;
}) {
  const options = Object.entries(openingKinds).filter(([kind]) => !saved.includes(kind));
  const lastDay = new Date(Date.parse(firstAgreement) - 86400000).toISOString().slice(0, 10);
  const [kind, setKind] = useState(options[0]?.[0] ?? "");
  const [through, setThrough] = useState(lastDay);
  const [reason, setReason] = useState("");
  const [review, setReview] = useState<FormData>();
  const [warning, setWarning] = useState("");
  const [dirty, setDirty] = useState(false);
  const [state, submit, pending] = useActionState(
    async (_: { error: string }, data: FormData) => saveAction(data),
    { error: "" },
  );
  if (!options.length) return null;
  const preview = review && readOpeningBalance(review, firstAgreement, today);
  return (
    <details className="border-border border-t pt-2">
      <summary className="cursor-pointer py-2 font-medium">Add opening balance</summary>
      <form
        data-unsaved-changes={dirty || pending ? "" : undefined}
        onChange={() => setDirty(true)}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const values = readOpeningBalance(data, firstAgreement, today);
          setWarning(typeof values === "string" ? values : "");
          if (typeof values !== "string") setReview(data);
        }}
      >
        <fieldset className="grid min-w-0 gap-4 pt-2 sm:grid-cols-2" disabled={pending}>
          <p className="text-muted-foreground sm:col-span-2">
            Enter one total per type for amounts from before {firstAgreement}. All fields are
            required.
          </p>
          <input type="hidden" name="agreementVersion" value={version} />
          <Choice
            name="openingKind"
            label="Balance type"
            options={Object.fromEntries(options)}
            value={kind}
            onChange={setKind}
          />
          <PayInput name="amount" label="Amount (GHS)" />
          <div className="grid gap-2">
            <Label htmlFor="through">Balance through</Label>
            <Input
              className="min-h-11"
              type="date"
              name="through"
              id="through"
              max={lastDay}
              required
              value={through}
              onChange={(e) => setThrough(e.target.value)}
            />
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="openingReason">Reason</Label>
            <Textarea
              name="reason"
              id="openingReason"
              value={reason}
              required
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          {warning || state.error ? (
            <p className="text-destructive sm:col-span-2" role="alert">
              {warning || state.error}
            </p>
          ) : null}
          <Button type="submit" className="min-h-11 justify-self-start sm:col-span-2">
            {pending ? "Saving…" : "Review balance"}
          </Button>
        </fieldset>
      </form>
      {preview && typeof preview !== "string" && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) setReview(undefined);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Save opening balance?</AlertDialogTitle>
              <AlertDialogDescription>
                {openingKinds[preview.kind]} · GHS {decimalText(preview.amount)} through{" "}
                {preview.through}.{" "}
                {preview.kind === "SALARY" || preview.kind === "COMMISSION"
                  ? "This increases earnings."
                  : "This adds an amount to recover."}{" "}
                You can only record this type once.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <p className="max-h-40 overflow-y-auto text-sm wrap-anywhere">{preview.reason}</p>
            <AlertDialogFooter>
              <AlertDialogCancel>Go back</AlertDialogCancel>
              <Button
                disabled={pending}
                onClick={() => {
                  if (!review) return;
                  setReview(undefined);
                  startTransition(() => submit(review));
                }}
              >
                Save balance
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </details>
  );
}

export type RateRow = {
  id: string;
  name: string;
  staffId: string;
  eligible: boolean;
  version: string;
  summary: string;
  scheduled: string | null;
};

export function PayrollForm({
  workers,
  settings,
  today,
  saveAction,
}: {
  workers?: RateRow[];
  settings: PaySettings & { version: string };
  today: string;
  saveAction: (data: FormData) => Promise<{ error: string }>;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [review, setReview] = useState<string[]>();
  const [dirty, setDirty] = useState(false);
  const [warning, setWarning] = useState("");
  const [state, submit, pending] = useActionState(
    async (_: { error: string }, data: FormData) => saveAction(data),
    { error: "" },
  );
  const title = workers ? "Update commission" : "Save defaults";
  function preview(data: FormData) {
    if (!workers) {
      const proposed = readSettings(data);
      if (typeof proposed === "string") return proposed;
      return ["Previous · " + settingsLabel(settings), "Proposed · " + settingsLabel(proposed)];
    }
    const change = readRateChange(data);
    if (typeof change === "string") return change;
    const rate = decimalText(change.commissionBps) + "%";
    return [
      "From " + change.effectiveDate + " · " + change.reason,
      ...workers
        .filter((w) => selected.includes(w.id))
        .map(
          (w) =>
            w.name +
            " (" +
            w.staffId +
            ") · " +
            (w.scheduled ?? w.summary) +
            " → " +
            rate +
            " commission",
        ),
    ];
  }
  return (
    <form
      ref={form}
      action={submit}
      data-unsaved-changes={dirty || pending ? "" : undefined}
      onChange={(event) => {
        if (event.target.id !== "searchPayroll") setDirty(true);
      }}
      onSubmit={(event) => {
        if (review) {
          setReview(undefined);
          return;
        }
        event.preventDefault();
        const result = preview(new FormData(event.currentTarget));
        setWarning(typeof result === "string" ? result : "");
        if (typeof result !== "string") setReview(result);
      }}
    >
      <fieldset
        disabled={pending}
        className="bg-card border-border grid min-w-0 gap-4 rounded-lg border p-4 sm:grid-cols-2 md:p-6"
      >
        <input type="hidden" name="defaultsVersion" value={settings.version} />
        {workers ? (
          <>
            <div className="grid gap-2 sm:col-span-2">
              <h2 className="text-lg font-semibold">Staff compensation</h2>
              <p className="text-muted-foreground text-sm">
                Select staff to set a commission rate. Use Edit for salary, hybrid pay or individual
                schedules.
              </p>
              <Label htmlFor="searchPayroll">Search staff</Label>
              <Input
                type="search"
                id="searchPayroll"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name or Staff ID"
              />
              <div className="divide-border max-h-96 divide-y overflow-y-auto">
                {workers.map((w) => (
                  <div
                    key={w.id}
                    hidden={
                      !(w.name + " " + w.staffId)
                        .toLowerCase()
                        .includes(search.trim().toLowerCase())
                    }
                  >
                    <div className="flex items-center justify-between gap-3 py-3">
                      <Label className="min-h-11 min-w-0 flex-1 gap-3">
                        <input
                          disabled={!w.eligible}
                          className="accent-primary size-4 shrink-0"
                          type="checkbox"
                          name="worker"
                          value={w.id + ":" + w.version}
                          checked={selected.includes(w.id)}
                          onChange={(e) =>
                            setSelected(
                              e.target.checked
                                ? [...selected, w.id]
                                : selected.filter((id) => id !== w.id),
                            )
                          }
                        />
                        <span className="grid gap-1 wrap-anywhere">
                          {w.name} · {w.staffId}
                          <span
                            className={
                              w.version
                                ? "text-muted-foreground font-normal"
                                : "text-status-warning-fg"
                            }
                          >
                            {w.summary}
                          </span>
                          {w.scheduled ? <span className="font-normal">{w.scheduled}</span> : null}
                        </span>
                      </Label>
                      <Button asChild variant="outline">
                        <AppNavigationLink
                          href={"/workers/" + w.id + "/edit#compensation"}
                          aria-label={"Edit " + w.name}
                        >
                          Edit
                        </AppNavigationLink>
                      </Button>
                    </div>
                  </div>
                ))}
                {!workers.some((w) =>
                  (w.name + " " + w.staffId).toLowerCase().includes(search.trim().toLowerCase()),
                ) ? (
                  <p className="text-muted-foreground py-3 text-sm">
                    {workers.length
                      ? "No matching staff."
                      : "Enroll staff to configure compensation."}
                  </p>
                ) : null}
              </div>
              <p className="text-sm" role="status">
                {selected.length} selected across all results
              </p>
            </div>
            <PayInput
              name="commissionRate"
              label="Commission (%)"
              initial={decimalText(settings.commissionBps)}
            />
            <ChangeFields
              today={today}
              allowPast={!workers.some((worker) => selected.includes(worker.id) && worker.version)}
            />
          </>
        ) : (
          <>
            <h2 className="text-lg font-semibold sm:col-span-2">Payroll settings</h2>
            <p className="text-muted-foreground text-sm sm:col-span-2">
              Defaults prefill new agreements. Existing terms stay unchanged.
            </p>
            <ScheduleFields initial={settings} />
          </>
        )}
        {warning || state.error ? (
          <p role="alert" className="text-destructive text-sm sm:col-span-2">
            {warning || state.error}
          </p>
        ) : null}
        <Button
          className="min-h-11 justify-self-start sm:col-span-2"
          type="submit"
          disabled={pending || Boolean(workers && !selected.length)}
        >
          {pending ? "Saving…" : workers ? "Review commission" : "Review defaults"}
        </Button>
      </fieldset>
      <AlertDialog
        open={!!review}
        onOpenChange={(open) => {
          if (!open) setReview(undefined);
        }}
      >
        <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>{title}?</AlertDialogTitle>
            <AlertDialogDescription>
              {workers
                ? "Existing salaries stay unchanged. Staff without terms start on commission only using the payroll defaults. Scheduled terms can only be updated on their scheduled date."
                : "Only new agreements will use these settings."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {review?.map((line, i) => (
            <p key={i} className="text-sm wrap-anywhere">
              {line}
            </p>
          ))}
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <Button type="button" disabled={pending} onClick={() => form.current?.requestSubmit()}>
              {title}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
