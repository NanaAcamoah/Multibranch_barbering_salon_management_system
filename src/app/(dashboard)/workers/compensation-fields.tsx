"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  decimalText,
  frequencies,
  payLabel,
  weekdays,
  type PaySettings,
  type Agreement,
} from "./compensation";

export function Choice({
  name,
  label,
  value,
  options,
  onChange,
}: {
  name: string;
  label: string;
  value: string;
  options: Record<string, string>;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Select name={name} value={value} onValueChange={onChange}>
        <SelectTrigger id={name} className="min-h-11 w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(options).map(([id, text]) => (
            <SelectItem key={id} value={id}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function PayInput({
  name,
  label,
  initial = "",
  required = true,
}: {
  name: string;
  label: string;
  initial?: string;
  required?: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        required={required}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        inputMode="decimal"
        autoComplete="off"
        pattern="[0-9]+([.][0-9]{1,2})?"
        title="Enter a number with up to two decimal places."
        className="min-h-11 tabular-nums"
      />
    </div>
  );
}

const weekOptions = Object.fromEntries(weekdays.map((label, i) => [i + 1, label]));
const monthOptions = Object.fromEntries(
  ["Last day", ...Array.from({ length: 31 }, (_, i) => "Day " + (i + 1))].map((label, i) => [
    i,
    label,
  ]),
);

export function ScheduleFields({
  initial,
  kind = "defaults",
}: {
  initial: PaySettings;
  kind?: string;
}) {
  const [commission, setCommission] = useState<string>(initial.commissionFrequency);
  const [salary, setSalary] = useState<string>(initial.salaryFrequency);
  const [weekly, setWeekly] = useState(String(initial.weeklyPayday));
  const [monthly, setMonthly] = useState(String(initial.monthlyPayday));
  const visible = [kind !== "salary" && commission, kind !== "commission" && salary];
  return (
    <>
      {kind !== "salary" ? (
        <>
          <PayInput
            name="commissionRate"
            label={kind === "defaults" ? "Suggested commission (%) · Optional" : "Commission (%)"}
            initial={decimalText(initial.commissionBps)}
            required={kind !== "defaults"}
          />
          <Choice
            name="commissionFrequency"
            label="Commission frequency"
            value={commission}
            options={frequencies}
            onChange={setCommission}
          />
        </>
      ) : (
        <input type="hidden" name="commissionFrequency" value={commission} />
      )}
      {kind !== "commission" ? (
        <Choice
          name="salaryFrequency"
          label="Salary frequency"
          value={salary}
          options={frequencies}
          onChange={setSalary}
        />
      ) : (
        <input type="hidden" name="salaryFrequency" value={salary} />
      )}
      <PayInput
        name="recovery"
        label="Maximum recovery (%)"
        initial={decimalText(initial.recoveryBps)}
      />
      {kind === "defaults" || visible.includes("WEEKLY") ? (
        <Choice
          name="weeklyPayday"
          label="Weekly payday"
          options={weekOptions}
          value={weekly}
          onChange={setWeekly}
        />
      ) : (
        <input type="hidden" name="weeklyPayday" value={weekly} />
      )}
      {kind === "defaults" || visible.includes("MONTHLY") ? (
        <Choice
          name="monthlyPayday"
          label="Monthly payday"
          options={monthOptions}
          value={monthly}
          onChange={setMonthly}
        />
      ) : (
        <input type="hidden" name="monthlyPayday" value={monthly} />
      )}
    </>
  );
}

export function ChangeFields({
  today,
  initialDate = today,
  changing = true,
  allowPast = false,
}: {
  today: string;
  initialDate?: string;
  changing?: boolean;
  allowPast?: boolean;
}) {
  const [date, setDate] = useState(initialDate);
  const [reason, setReason] = useState("");
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor="effectiveDate">
          {changing ? "Effective date" : "Compensation start date"}
        </Label>
        <Input
          type="date"
          id="effectiveDate"
          name="effectiveDate"
          min={changing && !allowPast ? today : undefined}
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="min-h-11"
        />
      </div>
      {changing ? (
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="compensationReason">Reason for change</Label>
          <Textarea
            id="compensationReason"
            name="compensationReason"
            value={reason}
            required
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      ) : null}
    </>
  );
}

export function CompensationFields({
  saved,
  settings,
  today,
  provider,
  branches,
  error,
  pending,
}: {
  saved?: Agreement;
  settings: PaySettings;
  today: string;
  provider: boolean;
  branches: { id: string; name: string }[];
  error?: string;
  pending: boolean;
}) {
  const [kind, setKind] = useState("keep");
  const [custom, setCustom] = useState(Boolean(saved && Object.keys(saved.shares).length));
  const initial = saved ?? settings;
  const options: Record<string, string> = {
    keep: saved ? "Keep saved terms" : "Set up later",
    salary: "Fixed salary",
  };
  if (provider) {
    options.commission = "Commission only";
    options.hybrid = "Salary + commission";
  }
  return (
    <fieldset
      id="compensation"
      disabled={pending}
      className="border-border grid min-w-0 gap-4 border-t pt-4 sm:grid-cols-2"
    >
      <legend className="text-sm font-medium">Compensation</legend>
      {saved && saved.effectiveDate > today ? (
        <p className="text-sm sm:col-span-2">
          Changing these terms will replace the scheduled agreement.
        </p>
      ) : null}
      <p className="text-muted-foreground text-sm sm:col-span-2">
        {saved
          ? payLabel(saved) + " · From " + saved.effectiveDate
          : "Optional. You can set this up later in Payroll."}
      </p>
      <Choice
        name="compensation"
        label="Compensation type"
        value={kind}
        options={options}
        onChange={setKind}
      />
      {saved && kind === "keep" ? (
        <Button
          type="button"
          variant="outline"
          className="self-end"
          onClick={() =>
            setKind(
              !provider || saved.commissionBps === null
                ? "salary"
                : saved.salaryPesewas
                  ? "hybrid"
                  : "commission",
            )
          }
        >
          Change terms
        </Button>
      ) : null}
      {kind !== "keep" ? (
        <>
          <input type="hidden" name="agreementVersion" value={saved?.version ?? ""} />
          {kind !== "commission" ? (
            <PayInput
              name="salary"
              label="Base salary (GHS)"
              initial={decimalText(saved?.salaryPesewas ?? null)}
            />
          ) : null}
          <ScheduleFields initial={initial} kind={kind} />
          {kind !== "commission" ? (
            <>
              <Label className="min-h-11 sm:col-span-2">
                <input
                  type="checkbox"
                  name="customShares"
                  checked={custom}
                  onChange={(e) => setCustom(e.target.checked)}
                  className="accent-primary size-4"
                />
                Set custom salary shares by branch
              </Label>
              <p className="text-muted-foreground text-sm sm:col-span-2">
                {custom
                  ? "Enter percentages totaling 100% for the assigned branches."
                  : "Salary is split equally across assigned branches."}
              </p>
              {custom
                ? branches.map((b) => (
                    <PayInput
                      key={b.id}
                      name={"share-" + b.id}
                      label={b.name + " (%)"}
                      initial={decimalText(saved?.shares[b.id] ?? null)}
                    />
                  ))
                : null}
            </>
          ) : null}
          <ChangeFields
            today={today}
            changing={Boolean(saved)}
            initialDate={saved && saved.effectiveDate > today ? saved.effectiveDate : today}
          />
        </>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-sm sm:col-span-2">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
