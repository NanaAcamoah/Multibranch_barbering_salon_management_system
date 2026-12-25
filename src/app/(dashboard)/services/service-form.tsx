"use client";

import { LoaderCircle, Trash2 } from "lucide-react";
import Image from "next/image";
import { useActionState, useEffect, useRef, useState } from "react";
import { AppNavigationLink } from "@/components/layout/app-navigation-link";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  getProfilePictureError,
  profilePictureTypes,
  profilePictureRequirements,
} from "../workers/profile-picture";
import { removeCatalogueItem, saveCatalogueItem, type CatalogueFormState } from "./actions";
import { availableServiceCode, serviceCodeBase } from "./service-code";

export function DeleteCatalogueItem({
  id,
  name,
  version,
  serviceVersions,
}: {
  id: string;
  name: string;
  version: string;
  serviceVersions?: Record<string, string>;
}) {
  const kind = serviceVersions ? "category" : "service";
  const count = serviceVersions ? Object.keys(serviceVersions).length : 0;
  const [state, submit, pending] = useActionState<CatalogueFormState, FormData>(
    removeCatalogueItem.bind(null, kind, id, version, serviceVersions ?? {}),
    {},
  );
  return (
    <AlertDialog key={JSON.stringify([version, serviceVersions])}>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-destructive hover:text-destructive size-11"
          title={"Delete " + kind}
          aria-label={`Delete ${kind} ${name}`}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault();
        }}
      >
        <form action={submit} className="space-y-4">
          <AlertDialogHeader>
            <AlertDialogTitle className="wrap-anywhere">
              Delete {kind} “{name}”?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {count > 0
                ? `This permanently deletes the category and ${count === 1 ? "the service in it" : "all " + count + " services"} across all branches.`
                : `This permanently deletes the ${kind} across all branches.`}{" "}
              Past sales will keep their original details.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {state.error && (
            <p role="alert" className="text-destructive text-sm">
              {state.error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={pending}>
              {pending ? "Deleting…" : "Delete " + kind}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}

type Branch = {
  id: string;
  name: string;
  code: string;
  status: string;
  available: boolean;
  pricePesewas: number | null;
};

function FieldError({ id, error }: { id: string; error?: string }) {
  return error ? (
    <p id={id + "-error"} className="text-destructive text-sm">
      {error}
    </p>
  ) : null;
}

function PriceField({
  branch,
  pricePesewas,
  error,
}: {
  branch?: string;
  pricePesewas?: number | null;
  error?: string;
}) {
  const id = branch ? "price-" + branch : "price";
  const [value, setValue] = useState(pricePesewas ? (pricePesewas / 100).toFixed(2) : "");
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{branch ? "Price override (GHS)" : "Standard price (GHS) *"}</Label>
      <Input
        id={id}
        name={id}
        required={!branch}
        inputMode="decimal"
        autoComplete="off"
        className="min-h-11 tabular-nums"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? id + "-error" : undefined}
      />
      <FieldError id={id} error={error} />
    </div>
  );
}

function BranchSetting({ branch, error }: { branch: Branch; error?: string }) {
  const [available, setAvailable] = useState(branch.available);
  return (
    <fieldset className="border-border grid min-w-0 items-center gap-2 border-t py-3 sm:grid-cols-2 sm:gap-4">
      <legend className="sr-only">
        {branch.name} ({branch.code})
      </legend>
      <input type="hidden" name="branchIds" value={branch.id} />
      <Label className="min-h-11 cursor-pointer gap-3 wrap-anywhere">
        <input
          type="checkbox"
          name={"available-" + branch.id}
          checked={available}
          onChange={(event) => setAvailable(event.target.checked)}
          className="accent-primary size-4 shrink-0"
        />
        <span>
          <span className="sr-only">Available at </span>
          {branch.name} ({branch.code}){branch.status === "INACTIVE" ? " · Inactive" : ""}
        </span>
      </Label>
      <PriceField branch={branch.id} pricePesewas={branch.pricePesewas} error={error} />
    </fieldset>
  );
}

export function ServiceForm({
  id,
  kind,
  initial,
  takenCodes,
  categories,
  branches,
}: {
  id: string;
  kind: "category" | "service";
  initial?: {
    name: string;
    active: boolean;
    updatedAt: Date;
    code?: string | null;
    categoryId?: string;
    description?: string | null;
    pricePesewas?: number;
    pictureUrl?: string;
  };
  takenCodes: string[];
  categories: { id: string; name: string; active: boolean }[];
  branches: Branch[];
}) {
  const service = kind === "service";
  const form = useRef<HTMLFormElement>(null);
  const [dirty, setDirty] = useState(false);
  const [name, setName] = useState(initial?.name ?? "");
  const [active, setActive] = useState(initial?.active ?? true);
  const [category, setCategory] = useState(initial?.categoryId ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [picture, setPicture] = useState<File>();
  const [remove, setRemove] = useState(false);
  const [state, submit, pending] = useActionState<CatalogueFormState, FormData>(async (_, data) => {
    if (picture) {
      const error = picture.size ? getProfilePictureError(picture) : "Choose a nonempty image.";
      if (error) return { fieldErrors: { picture: error } };
      data.set("picture", picture);
    }
    return saveCatalogueItem(kind, id, initial?.updatedAt.toISOString() ?? null, data);
  }, {});
  const errors = state.fieldErrors;
  const categoryName = categories.find((option) => option.id === category)?.name ?? "";
  const code =
    initial?.code ?? availableServiceCode(serviceCodeBase(categoryName, name), new Set(takenCodes));

  useEffect(() => {
    if (!dirty || pending) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, pending]);

  useEffect(() => {
    if (state.error || state.fieldErrors) {
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')?.focus();
    }
  }, [state]);

  return (
    <form
      ref={form}
      action={submit}
      data-unsaved-changes={dirty ? "" : undefined}
      onChange={() => setDirty(true)}
      autoComplete="off"
      className="bg-card text-card-foreground border-border rounded-lg border p-4 sm:p-6"
    >
      <fieldset className="grid min-w-0 gap-5" disabled={pending}>
        <div className="grid gap-2">
          <Label htmlFor="name">{service ? "Service name" : "Category name"} *</Label>
          <Input
            id="name"
            name="name"
            required
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="min-h-11"
            aria-invalid={Boolean(errors?.name)}
            aria-describedby={errors?.name ? "name-error" : undefined}
          />
          <FieldError id="name" error={errors?.name} />
        </div>
        {service && (
          <>
            <div className="grid gap-2">
              <Label htmlFor="categoryId">Category *</Label>
              <Select
                name="categoryId"
                value={category}
                disabled={pending}
                onValueChange={(value) => {
                  setCategory(value);
                  setDirty(true);
                }}
              >
                <SelectTrigger
                  id="categoryId"
                  className="min-h-11 w-full min-w-0"
                  aria-invalid={Boolean(errors?.categoryId)}
                  aria-describedby={errors?.categoryId ? "categoryId-error" : undefined}
                >
                  <SelectValue placeholder="Choose a category…" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.name}
                      {option.active ? "" : " · Inactive"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError id="categoryId" error={errors?.categoryId} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="code">Service code</Label>
              <Input
                id="code"
                readOnly
                value={code}
                className="bg-muted min-h-11"
                aria-describedby="code-hint"
              />
              <p id="code-hint" className="text-muted-foreground text-sm">
                {initial?.code
                  ? "This code stays the same when you edit the service."
                  : "Generated from the category and service name. A number is added if the code is taken."}
              </p>
            </div>
            <PriceField pricePesewas={initial?.pricePesewas} error={errors?.price} />
            <div className="grid gap-2">
              <Label htmlFor="description">Description (optional)</Label>
              <Textarea
                name="description"
                id="description"
                maxLength={500}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                aria-invalid={Boolean(errors?.description)}
                aria-describedby={errors?.description ? "description-error" : undefined}
              />
              <FieldError id="description" error={errors?.description} />
            </div>
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="picture">Service photo (optional)</Label>
              {initial?.pictureUrl && !picture && (
                <div className="flex items-center gap-3">
                  <Image
                    alt="Current service photo"
                    src={initial.pictureUrl}
                    width={64}
                    height={64}
                    unoptimized
                    className="size-16 rounded-md object-cover"
                  />
                  <Label className="min-h-11 cursor-pointer">
                    <input
                      type="checkbox"
                      name="removePicture"
                      checked={remove}
                      className="accent-primary size-4"
                      onChange={(event) => setRemove(event.target.checked)}
                    />
                    Remove photo
                  </Label>
                </div>
              )}
              <Input
                type="file"
                id="picture"
                accept={profilePictureTypes.join(",")}
                className="min-h-11"
                aria-invalid={Boolean(errors?.picture)}
                aria-describedby={errors?.picture ? "photo-help picture-error" : "photo-help"}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    setPicture(file);
                    setRemove(false);
                  }
                  event.target.value = "";
                }}
              />
              {picture && (
                <div className="flex flex-wrap items-center gap-2">
                  <span role="status" className="text-sm wrap-anywhere">
                    {picture.name}
                  </span>
                  <Button type="button" variant="outline" onClick={() => setPicture(undefined)}>
                    Discard new photo
                  </Button>
                </div>
              )}
              <p id="photo-help" className="text-muted-foreground text-sm">
                {profilePictureRequirements} Anyone with the photo link can view it.
              </p>
              <FieldError id="picture" error={errors?.picture} />
            </div>
          </>
        )}
        <div>
          <Label className="min-h-11 cursor-pointer gap-3">
            <input
              type="checkbox"
              name="active"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
              className="accent-primary size-4"
            />
            Active
          </Label>
          <p className="text-muted-foreground text-sm">
            {service
              ? "Only active services in active categories appear at the POS."
              : "Deactivating this category hides all its services from the POS."}
          </p>
        </div>
        {service && (
          <div className="space-y-2">
            <h2 className="text-lg font-semibold">Branch availability and pricing</h2>
            <p className="text-muted-foreground text-sm">
              Uncheck a branch to hide this service there. Leave the price blank to use the standard
              price. New branches start with the service available at the standard price.
            </p>
            {branches.map((branch) => (
              <BranchSetting
                key={branch.id}
                branch={branch}
                error={errors?.["price-" + branch.id]}
              />
            ))}
          </div>
        )}
        {(state.error || errors) && (
          <p role="alert" tabIndex={-1} className="text-destructive text-sm">
            {state.error ?? "Check the highlighted fields and try again."}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" className="min-h-11" disabled={pending}>
            {pending && <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />}
            {pending ? (picture ? "Uploading and saving…" : "Saving…") : "Save " + kind}
          </Button>
          <Button asChild variant="outline" className="min-h-11">
            <AppNavigationLink href="/services">Cancel</AppNavigationLink>
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
