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
import { ChangeFields, Choice, PayInput } from "./compensation-fields";
import {
  decimalText,
  isStandardLevel,
  standardLevelNames,
  levelLabel,
  openingKinds,
  readOpeningBalance,
  readRateChange,
  readSettings,
  settingsLabel,
  type PayrollDefaults,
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
  manager: boolean;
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
  settings: PayrollDefaults & { version: string };
  today: string;
  saveAction: (data: FormData) => Promise<{ error: string }>;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [level, setLevel] = useState("choose");
  const [review, setReview] = useState<string[]>();
  const [dirty, setDirty] = useState(false);
  const [warning, setWarning] = useState("");
  const [state, submit, pending] = useActionState(
    async (_: { error: string }, data: FormData) => saveAction(data),
    { error: "" },
  );
  const title = workers ? "Update staff levels" : "Save defaults";
  function preview(data: FormData) {
    if (!workers) {
      const proposed = readSettings(data);
      if (typeof proposed === "string") return proposed;
      return ["Previous · " + settingsLabel(settings), "Proposed · " + settingsLabel(proposed)];
    }
    const change = readRateChange(data);
    if (typeof change === "string") return change;
    if (
      change.level === "BRANCH_MANAGER" &&
      workers.some((w) => selected.includes(w.id) && !w.manager)
    )
      return "Select only managers who provide barber services for this level.";
    const rate = standardLevelNames[change.level] + " · " + levelLabel(change.level, settings);
    return [
      "From " + change.effectiveDate + " · Paid at month-end · " + change.reason,
      ...workers
        .filter((w) => selected.includes(w.id))
        .map((w) => w.name + " (" + w.staffId + ") · " + (w.scheduled ?? w.summary) + " → " + rate),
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
                Select service providers to assign a staff level. Use Edit for individual salaries.
                Pay is due at month-end.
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
            <Choice
              name="level"
              label="Staff level"
              options={{ choose: "Choose a level", ...standardLevelNames }}
              value={level}
              onChange={setLevel}
            />
            {isStandardLevel(level) && (
              <p
                role="status"
                className="bg-accent text-accent-foreground self-end rounded-lg p-3 text-sm font-medium"
              >
                {levelLabel(level, settings)}
              </p>
            )}
            <ChangeFields
              today={today}
              allowPast={!workers.some((worker) => selected.includes(worker.id) && worker.version)}
            />
          </>
        ) : (
          <>
            <h2 className="text-lg font-semibold sm:col-span-2">Payroll settings</h2>
            <p className="text-muted-foreground text-sm sm:col-span-2">
              These amounts apply when you assign a level. To update existing agreements, assign the
              level again in Staff compensation.
            </p>
            <PayInput
              name="probationSalary"
              label="Probationary monthly salary (GHS)"
              initial={decimalText(settings.probationPesewas)}
            />
            <PayInput
              name="entryRate"
              label="Entry Level commission (%)"
              initial={decimalText(settings.entryBps)}
            />
            <PayInput
              name="middleRate"
              label="Middle Level commission (%)"
              initial={decimalText(settings.middleBps)}
            />
            <PayInput
              name="managerRate"
              label="Branch Manager commission (%)"
              initial={decimalText(settings.managerBps)}
            />
            <p className="text-muted-foreground text-sm sm:col-span-2">
              Commission applies to personal services only. Probationary staff earn a monthly salary
              without commission.
            </p>
            <h3 className="font-semibold sm:col-span-2">Daily leave pay</h3>
            <p className="text-muted-foreground text-sm sm:col-span-2">
              Approved leave uses the rates in effect at approval. Off days earn no leave pay. Fixed
              salaries continue on both.
            </p>
            <PayInput
              name="entryLeave"
              label="Entry Level (GHS per day)"
              initial={decimalText(settings.entryLeave)}
            />
            <PayInput
              name="middleLeave"
              label="Middle Level (GHS per day)"
              initial={decimalText(settings.middleLeave)}
            />
            <PayInput
              name="managerLeave"
              label="Branch Manager (GHS per day)"
              initial={decimalText(settings.managerLeave)}
            />
            <h3 className="font-semibold sm:col-span-2">Monthly pay and recovery</h3>
            <PayInput
              name="recovery"
              label="Maximum recovery (%)"
              initial={decimalText(settings.recoveryBps)}
            />
            <p className="text-muted-foreground self-end text-sm">
              New agreements pay on the last day of each month. This limit caps deductions and
              advance repayments per payday. Unpaid balances carry forward. Staff with saved terms
              keep their recovery limit when you change their pay.
            </p>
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
          {pending ? "Saving…" : workers ? "Review levels" : "Review defaults"}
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
                ? "The selected level replaces previous salary and commission terms from the effective date. Scheduled terms can only be updated on their scheduled date."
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
