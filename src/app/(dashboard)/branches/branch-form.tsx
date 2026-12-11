"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type BranchFormState, saveBranchDetails } from "./actions";

const fields = [
  { name: "name", label: "Branch name", type: "text" },
  { name: "code", label: "Branch code", type: "text" },
  { name: "location", label: "Location", type: "text" },
  { name: "contactNumber", label: "Contact number", type: "tel" },
] as const;

type BranchFormValues = Record<(typeof fields)[number]["name"] | "description", string>;

const emptyValues: BranchFormValues = {
  name: "",
  code: "",
  location: "",
  contactNumber: "",
  description: "",
};

export function BranchForm({
  branchId = null,
  initialValues = emptyValues,
}: {
  branchId?: string | null;
  initialValues?: BranchFormValues;
}) {
  const [state, submit, pending] = useActionState<BranchFormState, FormData>(
    saveBranchDetails.bind(null, branchId),
    {},
  );
  const [values, setValues] = useState(initialValues);
  const dirty = Object.entries(values).some(
    ([name, value]) => value !== initialValues[name as keyof BranchFormValues],
  );

  useEffect(() => {
    if (!dirty || pending) return;

    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty, pending]);

  return (
    <form
      action={submit}
      data-unsaved-changes={dirty || undefined}
      className="bg-card border-border grid gap-5 rounded-lg border p-5 sm:p-6"
    >
      {state.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
      {fields.map(({ name, label, type }) => {
        const error = state.fieldErrors?.[name];
        const errorId = `${name}-error`;

        return (
          <div className="grid gap-2" key={name}>
            <Label htmlFor={name}>{label}</Label>
            <Input
              id={name}
              name={name}
              type={type}
              value={values[name]}
              required
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : undefined}
              onChange={(event) => setValues({ ...values, [name]: event.target.value })}
            />
            {error && (
              <p id={errorId} role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
          </div>
        );
      })}
      <div className="grid gap-2">
        <Label htmlFor="description">Description (optional)</Label>
        <Textarea
          id="description"
          name="description"
          value={values.description}
          onChange={(event) => setValues({ ...values, description: event.target.value })}
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : branchId ? "Save changes" : "Create branch"}
        </Button>
        <Button asChild variant="outline">
          <Link
            href="/branches"
            onNavigate={(event) => {
              if (dirty && !window.confirm("Discard your unsaved branch changes?")) {
                event.preventDefault();
              }
            }}
          >
            Cancel
          </Link>
        </Button>
      </div>
    </form>
  );
}
