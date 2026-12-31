"use client";

import { Camera, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { saveWorker, saveWorkerBranches, type WorkerFormState } from "./actions";
import {
  getProfilePictureError,
  profilePictureRequirements,
  profilePictureTypes,
} from "./profile-picture";
import { workerRoleLabels } from "./worker-roles";
import { WorkerAvatar } from "./worker-avatar";
import { CompensationFields } from "./compensation-fields";
import {
  decimalText,
  payLabel,
  readAgreement,
  type Agreement,
  type PayrollDefaults,
} from "./compensation";

type Branch = { id: string; name: string; code: string; status: "ACTIVE" | "INACTIVE" };

function BranchOptions({
  branches,
  value,
  onChange,
  error,
}: {
  branches: Branch[];
  value: string[];
  onChange: (value: string[]) => void;
  error?: string;
}) {
  return (
    <fieldset className="grid gap-2" aria-describedby={error ? "worker-branches-error" : undefined}>
      <legend className="mb-2 text-sm font-medium">Branch assignments</legend>
      {branches.map(({ id, name, code, status }) => (
        <Label key={id} className="min-h-10 cursor-pointer gap-3">
          <input
            type="checkbox"
            name="branchIds"
            value={id}
            checked={value.includes(id)}
            onChange={(event) =>
              onChange(
                event.target.checked ? [...value, id] : value.filter((branchId) => branchId !== id),
              )
            }
            className="accent-primary size-4 shrink-0"
          />
          {name} ({code}){status === "INACTIVE" ? " · Inactive" : ""}
        </Label>
      ))}
      {!branches.length && (
        <p className="text-muted-foreground text-sm">Add an active branch first.</p>
      )}
      {error && <FieldError id="worker-branches-error">{error}</FieldError>}
    </fieldset>
  );
}

function FieldError({ id, children }: { id?: string; children: string }) {
  return (
    <p id={id} role="alert" className="text-destructive text-sm">
      {children}
    </p>
  );
}

type SavedBank = { bankName: string; lastFour: string; version: string } | "unavailable" | null;

const bankFields = [
  ["bankName", "Bank name"],
  ["bankBranch", "Bank branch (optional)"],
  ["accountHolder", "Account holder’s name"],
  ["accountNumber", "Account number"],
] as const;

function BankDetails({
  saved,
  errors,
  pending,
}: {
  saved?: SavedBank;
  errors: WorkerFormState["fieldErrors"];
  pending: boolean;
}) {
  const [action, setAction] = useState<"replace" | "remove" | "">("");
  const [fields, setFields] = useState({
    bankName: "",
    bankBranch: "",
    accountHolder: "",
    accountNumber: "",
  });
  const required = action === "replace" || Object.values(fields).some((value) => value.trim());

  return (
    <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2" disabled={pending}>
      <legend className="mb-2 text-sm font-medium">Bank details (optional)</legend>
      {saved === "unavailable" ? (
        <p className="text-muted-foreground text-sm sm:col-span-2">
          Saved bank details are unavailable. You can still edit the rest of this profile.
        </p>
      ) : saved ? (
        <div className="grid gap-2 sm:col-span-2">
          <p className="text-sm wrap-anywhere">
            {saved.bankName} · Account ending in {saved.lastFour}
          </p>
          {action ? (
            <>
              <input type="hidden" name="bankAction" value={action} />
              <input type="hidden" name="bankVersion" value={saved.version} />
              <p role="status" className="text-muted-foreground text-sm">
                {action === "replace"
                  ? "Enter the new account details below to replace this account when you save."
                  : "Saving changes will remove this account."}
              </p>
              <Button
                type="button"
                className="justify-self-start"
                variant="outline"
                onClick={() => {
                  setFields({ bankName: "", bankBranch: "", accountHolder: "", accountNumber: "" });
                  setAction("");
                }}
              >
                Keep saved account
              </Button>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setAction("replace")}>
                Replace account
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                  >
                    Remove bank details
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Remove bank details?</AlertDialogTitle>
                    <AlertDialogDescription>
                      The account ending in {saved.lastFour} will be removed when you save changes
                      to this staff profile.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={() => setAction("remove")}>
                      Remove bank details
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm sm:col-span-2">
          Leave blank or enter the bank name, account holder’s name and account number.
        </p>
      )}
      {(!saved || action === "replace") &&
        bankFields.map(([name, label]) => {
          const error = errors?.[name];
          const number = name === "accountNumber";
          return (
            <div key={name} className="grid content-start gap-2">
              <Label htmlFor={name}>{label}</Label>
              <Input
                id={name}
                name={name}
                autoComplete="off"
                inputMode={number ? "numeric" : undefined}
                maxLength={number ? 32 : 120}
                required={required && name !== "bankBranch"}
                value={fields[name]}
                onChange={(event) => setFields({ ...fields, [name]: event.target.value })}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? name + "-error" : undefined}
              />
              {error && <FieldError id={name + "-error"}>{error}</FieldError>}
            </div>
          );
        })}
    </fieldset>
  );
}

export function WorkerForm({
  id,
  branches = [],
  initial,
  payroll,
}: {
  id: string;
  branches?: Branch[];
  payroll?: { settings: PayrollDefaults; saved?: Agreement; today: string };
  initial?: {
    fullName: string;
    employmentStartDate: string | null;
    phoneNumber: string;
    guarantorName: string | null;
    guarantorPhoneNumber: string | null;
    bank: SavedBank;
    role: string;
    managerBarber: boolean;
    pictureUrl?: string;
  };
}) {
  const pictureInput = useRef<HTMLInputElement>(null);
  const workerForm = useRef<HTMLFormElement>(null);
  const [review, setReview] = useState<Agreement>();
  const [payError, setPayError] = useState("");
  const [dirty, setDirty] = useState(false);
  const errorSummary = useRef<HTMLDivElement>(null);
  const [picture, setPicture] = useState<File>();
  const [pictureError, setPictureError] = useState<string>();
  const [previewUrl, setPreviewUrl] = useState<string>();
  const editing = Boolean(initial);
  const [state, submit, pending] = useActionState<
    WorkerFormState & { submittedPicture?: File },
    FormData
  >(async (_previousState, data) => {
    if (picture) data.set("profilePicture", picture);
    return {
      ...(await saveWorker(id, editing ? "edit" : "enroll", data)),
      submittedPicture: picture,
    };
  }, {});
  const [fullName, setFullName] = useState(initial?.fullName ?? "");
  const [phoneNumber, setPhoneNumber] = useState(initial?.phoneNumber ?? "");
  const [guarantorName, setGuarantorName] = useState(initial?.guarantorName ?? "");
  const [guarantorPhoneNumber, setGuarantorPhoneNumber] = useState(
    initial?.guarantorPhoneNumber ?? "",
  );
  const [role, setRole] = useState(initial?.role ?? "");
  const [managerBarber, setManagerBarber] = useState(initial?.managerBarber ?? false);
  const [startDate, setStartDate] = useState(initial?.employmentStartDate ?? "");
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const provider = role === "BARBER" || (role === "MANAGER" && managerBarber);
  const assigned = editing ? branches : branches.filter((branch) => branchIds.includes(branch.id));
  const errors = state.fieldErrors;
  const avatarError =
    pictureError ?? (state.submittedPicture === picture ? errors?.profilePicture : undefined);
  const hasFieldErrors =
    Boolean(avatarError) || Object.keys(errors ?? {}).some((field) => field !== "profilePicture");
  const uploadingPhoto = pending && Boolean(picture);

  useEffect(() => {
    if (state.error || state.fieldErrors) errorSummary.current?.focus();
  }, [state]);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  return (
    <form
      ref={workerForm}
      data-unsaved-changes={dirty || pending ? "" : undefined}
      onChange={() => setDirty(true)}
      action={submit}
      onSubmit={(event) => {
        if (!payroll) return;
        if (review) {
          // Preserve the selected level and individual rates if saving fails validation.
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setReview(undefined);
          startTransition(() => submit(data));
          return;
        }
        const agreement = readAgreement(new FormData(event.currentTarget), provider);
        setPayError("");
        if (!agreement) return;
        event.preventDefault();
        if (typeof agreement === "string") {
          setPayError(agreement);
          event.currentTarget
            .querySelector<HTMLElement>("#compensation")
            ?.scrollIntoView({ block: "center" });
        } else setReview(agreement);
      }}
      noValidate
      className="bg-card border-border grid gap-5 rounded-lg border p-5 sm:p-6"
    >
      {(state.error || (errors && hasFieldErrors)) && (
        <div
          ref={errorSummary}
          tabIndex={-1}
          className="bg-status-danger-bg text-status-danger-fg rounded-md px-4 py-3 text-sm"
        >
          {state.error ??
            (avatarError && Object.keys(errors ?? {}).length === 1
              ? avatarError
              : "Check the highlighted fields and try again.")}
        </div>
      )}
      <div className="border-border grid gap-2 border-b pb-5">
        <div className="flex items-center gap-4">
          <WorkerAvatar src={previewUrl ?? initial?.pictureUrl} size={64} />
          <div className="grid min-w-0 justify-items-start gap-2">
            <input
              ref={pictureInput}
              type="file"
              accept={profilePictureTypes.join(",")}
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (!file) return;

                const error = getProfilePictureError(file);
                event.currentTarget.value = "";
                setPictureError(error);
                if (error) return;

                setPicture(file);
                setPreviewUrl(URL.createObjectURL(file));
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={pending}
                aria-describedby={
                  avatarError ? "profilePicture-hint profilePicture-error" : "profilePicture-hint"
                }
                onClick={() => pictureInput.current?.click()}
              >
                <Camera aria-hidden="true" />
                {picture || initial?.pictureUrl ? "Change photo" : "Upload photo"}
              </Button>
              {picture && (
                <Button
                  type="button"
                  variant="ghost"
                  size="lg"
                  disabled={pending}
                  onClick={() => {
                    setPicture(undefined);
                    setPreviewUrl(undefined);
                    setPictureError(undefined);
                  }}
                >
                  {editing ? "Discard new photo" : "Skip photo"}
                </Button>
              )}
            </div>
            <p id="profilePicture-hint" className="text-muted-foreground text-sm">
              {editing ? profilePictureRequirements : `Optional. ${profilePictureRequirements}`}
              {" Anyone with the photo link can view it."}
            </p>
          </div>
        </div>
        <div role="status" className="text-muted-foreground text-sm empty:absolute">
          {uploadingPhoto ? (
            <span className="flex items-center gap-2">
              <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
              Uploading photo and saving profile…
            </span>
          ) : picture && !avatarError ? (
            <p>
              Photo selected. Upload starts when you{" "}
              {editing ? "save changes" : "enroll this staff member"}.
            </p>
          ) : null}
        </div>
        {avatarError && <FieldError id="profilePicture-error">{avatarError}</FieldError>}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="fullName">Full name</Label>
        <Input
          id="fullName"
          name="fullName"
          autoComplete="off"
          maxLength={120}
          required
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          aria-invalid={Boolean(errors?.fullName)}
          aria-describedby={errors?.fullName ? "fullName-error" : undefined}
        />
        {errors?.fullName && <FieldError id="fullName-error">{errors.fullName}</FieldError>}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="phoneNumber">Phone number</Label>
        <Input
          id="phoneNumber"
          name="phoneNumber"
          type="tel"
          autoComplete="off"
          maxLength={32}
          required
          value={phoneNumber}
          onChange={(event) => setPhoneNumber(event.target.value)}
          aria-invalid={Boolean(errors?.phoneNumber)}
          aria-describedby={errors?.phoneNumber ? "phoneNumber-error" : undefined}
        />
        {errors?.phoneNumber && (
          <FieldError id="phoneNumber-error">{errors.phoneNumber}</FieldError>
        )}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="role">Role</Label>
        <Select name="role" value={role} onValueChange={setRole} required>
          <SelectTrigger
            id="role"
            aria-invalid={Boolean(errors?.role)}
            aria-describedby={errors?.role ? "role-error" : undefined}
          >
            <SelectValue placeholder="Choose a role" />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(workerRoleLabels).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors?.role && <FieldError id="role-error">{errors.role}</FieldError>}
      </div>
      {role === "MANAGER" && (
        <Label className="min-h-11 cursor-pointer gap-3">
          <input
            type="checkbox"
            name="managerBarber"
            checked={managerBarber}
            onChange={(event) => setManagerBarber(event.target.checked)}
            className="accent-primary size-4 shrink-0"
          />
          Also works as a barber
        </Label>
      )}
      {(role === "BARBER" || (role === "MANAGER" && managerBarber)) && (
        <div className="grid gap-2">
          <Label htmlFor="employmentStartDate">Employment start date (optional)</Label>
          <Input
            id="employmentStartDate"
            name="employmentStartDate"
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            aria-invalid={Boolean(errors?.employmentStartDate)}
            aria-describedby={errors?.employmentStartDate ? "start-date-error" : undefined}
          />
          {errors?.employmentStartDate && (
            <FieldError id="start-date-error">{errors.employmentStartDate}</FieldError>
          )}
        </div>
      )}
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Guarantor (optional)</legend>
        <p className="text-muted-foreground text-sm sm:col-span-2">
          Enter both details or leave both fields blank.
        </p>
        <div className="grid content-start gap-2">
          <Label htmlFor="guarantorName">Guarantor name</Label>
          <Input
            id="guarantorName"
            name="guarantorName"
            autoComplete="off"
            maxLength={120}
            required={Boolean(guarantorPhoneNumber.trim())}
            value={guarantorName}
            onChange={(event) => setGuarantorName(event.target.value)}
            aria-invalid={Boolean(errors?.guarantorName)}
            aria-describedby={errors?.guarantorName ? "guarantorName-error" : undefined}
          />
          {errors?.guarantorName && (
            <FieldError id="guarantorName-error">{errors.guarantorName}</FieldError>
          )}
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor="guarantorPhoneNumber">Guarantor phone number</Label>
          <Input
            id="guarantorPhoneNumber"
            name="guarantorPhoneNumber"
            type="tel"
            autoComplete="off"
            maxLength={32}
            required={Boolean(guarantorName.trim())}
            value={guarantorPhoneNumber}
            onChange={(event) => setGuarantorPhoneNumber(event.target.value)}
            aria-invalid={Boolean(errors?.guarantorPhoneNumber)}
            aria-describedby={
              errors?.guarantorPhoneNumber ? "guarantorPhoneNumber-error" : undefined
            }
          />
          {errors?.guarantorPhoneNumber && (
            <FieldError id="guarantorPhoneNumber-error">{errors.guarantorPhoneNumber}</FieldError>
          )}
        </div>
      </fieldset>
      <BankDetails
        key={initial?.bank && initial.bank !== "unavailable" ? initial.bank.version : "empty"}
        saved={initial?.bank}
        errors={errors}
        pending={pending}
      />
      {!editing && (
        <BranchOptions
          branches={branches}
          value={branchIds}
          onChange={setBranchIds}
          error={errors?.branchIds}
        />
      )}
      {payroll && (
        <CompensationFields
          key={role + String(provider)}
          {...payroll}
          manager={role === "MANAGER"}
          provider={provider}
          branches={assigned}
          pending={pending}
          error={payError || errors?.compensation}
        />
      )}
      <AlertDialog
        open={Boolean(review)}
        onOpenChange={(open) => {
          if (!open) setReview(undefined);
        }}
      >
        <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm compensation</AlertDialogTitle>
            <AlertDialogDescription className="wrap-anywhere">
              Save these terms with the staff profile for {fullName || "this worker"}?
            </AlertDialogDescription>
          </AlertDialogHeader>
          {review && (
            <div className="grid gap-2 text-sm wrap-anywhere">
              {payroll?.saved && <p>Previous · {payLabel(payroll.saved)}</p>}
              {payroll?.saved && payroll.saved.effectiveDate > payroll.today ? (
                <p>This replaces the terms scheduled for {payroll.saved.effectiveDate}.</p>
              ) : null}
              <p className="font-medium">
                From {review.effectiveDate} · {payLabel(review)}
              </p>
              <p>Maximum recovery · {decimalText(review.recoveryBps)}%</p>
              {review.salaryPesewas !== null && (
                <p>
                  Salary allocation ·{" "}
                  {Object.keys(review.shares).length
                    ? assigned
                        .map((b) => b.name + " " + decimalText(review.shares[b.id]) + "%")
                        .join(", ")
                    : "Equal shares"}
                </p>
              )}
              {review.reason && <p>{review.reason}</p>}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <Button
              type="button"
              disabled={pending}
              onClick={() => workerForm.current?.requestSubmit()}
            >
              Confirm and save
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending || (!editing && !branches.length)}>
          {uploadingPhoto
            ? "Uploading photo…"
            : pending
              ? editing
                ? "Saving…"
                : "Enrolling…"
              : editing
                ? "Save changes"
                : "Enroll staff"}
        </Button>
        <Button asChild variant="outline">
          <Link href={editing ? `/workers/${id}` : "/workers"}>Cancel</Link>
        </Button>
      </div>
      <p role="status" className="sr-only">
        {pending && !uploadingPhoto ? (editing ? "Saving staff profile…" : "Enrolling staff…") : ""}
      </p>
    </form>
  );
}

export function WorkerBranchesForm({
  id,
  branches,
  initialIds,
}: {
  id: string;
  branches: Branch[];
  initialIds: string[];
}) {
  const [state, submit, pending] = useActionState<WorkerFormState, FormData>(
    saveWorkerBranches.bind(null, id, initialIds),
    {},
  );
  const [branchIds, setBranchIds] = useState(initialIds);
  const dirty =
    branchIds.length !== initialIds.length ||
    branchIds.some((branchId) => !initialIds.includes(branchId));
  return (
    <form
      action={submit}
      data-unsaved-changes={dirty || undefined}
      className="bg-card border-border grid gap-4 rounded-lg border p-5 sm:p-6"
    >
      {state.error && <FieldError>{state.error}</FieldError>}
      <BranchOptions
        branches={branches}
        value={branchIds}
        onChange={setBranchIds}
        error={state.fieldErrors?.branchIds}
      />
      <p className="text-muted-foreground text-sm">Clear a branch to end the current assignment.</p>
      <div>
        <Button type="submit" disabled={pending || !dirty}>
          {pending ? "Saving…" : "Save assignments"}
        </Button>
      </div>
    </form>
  );
}
