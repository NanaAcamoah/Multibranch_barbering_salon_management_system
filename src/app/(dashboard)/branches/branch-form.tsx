"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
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

type BranchFormValues = Record<
  (typeof fields)[number]["name"] | "description" | "attendanceLatitude" | "attendanceLongitude",
  string
>;

const emptyValues: BranchFormValues = {
  name: "",
  code: "",
  location: "",
  contactNumber: "",
  description: "",
  attendanceLatitude: "",
  attendanceLongitude: "",
};

type LocationCapture =
  | { status: "idle" | "pending" | "captured" }
  | { status: "approximate"; coords: GeolocationCoordinates }
  | { status: "error"; message: string };

const setupAccuracyMeters = 50;
const approximateAccuracyMeters = 100;
const captureTimeoutMs = 20_000;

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
  const [locationCapture, setLocationCapture] = useState<LocationCapture>({ status: "idle" });
  const stopCapture = useRef<(() => void) | null>(null);
  const locating = locationCapture.status === "pending";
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

  useEffect(() => () => stopCapture.current?.(), []);

  function fillCoordinates(coords: GeolocationCoordinates) {
    setValues((current) => ({
      ...current,
      attendanceLatitude: coords.latitude.toFixed(6),
      attendanceLongitude: coords.longitude.toFixed(6),
    }));
    setLocationCapture({ status: "captured" });
  }

  function captureLocation() {
    const geolocation = navigator.geolocation;
    if (!geolocation) {
      setLocationCapture({
        status: "error",
        message:
          "Location is unavailable in this browser. Use the staff portal over HTTPS on your phone or enter the coordinates below.",
      });
      return;
    }

    setLocationCapture({ status: "pending" });
    let best: GeolocationCoordinates | undefined;
    let active = true;
    const watchId = geolocation.watchPosition(
      ({ coords }) => {
        if (!active) return;
        if (!best || coords.accuracy < best.accuracy) best = coords;
        if (coords.accuracy <= setupAccuracyMeters) {
          stopCapture.current?.();
          fillCoordinates(coords);
        }
      },
      (error) => {
        if (!active || error.code !== error.PERMISSION_DENIED) return;
        stopCapture.current?.();
        setLocationCapture({
          status: "error",
          message:
            "Allow location access and enable precise location for your browser, then try again.",
        });
      },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    const timer = window.setTimeout(() => {
      stopCapture.current?.();
      if (best && best.accuracy <= approximateAccuracyMeters) {
        setLocationCapture({ status: "approximate", coords: best });
        return;
      }
      setLocationCapture({
        status: "error",
        message: best
          ? `Your best reading had an estimated accuracy of ${Math.ceil(best.accuracy)} metres. Enable precise location for your browser and retry, or enter the shop’s map coordinates below.`
          : "No location reading came through. Check that location is enabled on your phone, or enter the shop’s map coordinates below.",
      });
    }, captureTimeoutMs);

    stopCapture.current = () => {
      active = false;
      geolocation.clearWatch(watchId);
      window.clearTimeout(timer);
      stopCapture.current = null;
    };
  }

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
      <fieldset className="grid gap-3" aria-describedby="attendance-location-help">
        <legend className="mb-2 text-sm font-medium">Attendance location (optional)</legend>
        <p id="attendance-location-help" className="text-muted-foreground text-sm">
          Open this page on your phone at the shop and use your current location, or enter the
          coordinates below.
        </p>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 justify-self-start"
          disabled={locating || pending}
          onClick={captureLocation}
        >
          {locating ? "Finding location…" : "Use current location"}
        </Button>
        {locationCapture.status === "captured" && (
          <p role="status" className="text-sm">
            Location filled in. Save the branch to use it for check-in.
          </p>
        )}
        {locationCapture.status === "approximate" && (
          <div className="grid gap-2">
            <p role="status" className="text-muted-foreground text-sm">
              The best reading had an estimated accuracy of{" "}
              {Math.ceil(locationCapture.coords.accuracy)} metres. Only use it if you’re at the
              shop.
            </p>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 justify-self-start"
              disabled={pending}
              onClick={() => fillCoordinates(locationCapture.coords)}
            >
              Use approximate location
            </Button>
          </div>
        )}
        {locationCapture.status === "error" && (
          <p role="alert" className="text-destructive text-sm">
            {locationCapture.message}
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            { name: "attendanceLatitude", label: "Latitude", limit: 90 },
            { name: "attendanceLongitude", label: "Longitude", limit: 180 },
          ].map(({ name, label, limit }) => (
            <div key={name} className="grid gap-2">
              <Label htmlFor={name}>{label}</Label>
              <Input
                id={name}
                name={name}
                type="number"
                min={-limit}
                max={limit}
                step="any"
                readOnly={locating}
                value={values[name as keyof BranchFormValues]}
                aria-invalid={Boolean(state.fieldErrors?.attendanceCoordinates)}
                aria-describedby={
                  state.fieldErrors?.attendanceCoordinates ? "attendance-location-error" : undefined
                }
                onChange={(event) => {
                  setValues({ ...values, [name]: event.target.value });
                  setLocationCapture({ status: "idle" });
                }}
              />
            </div>
          ))}
        </div>
        {state.fieldErrors?.attendanceCoordinates && (
          <p id="attendance-location-error" role="alert" className="text-destructive text-sm">
            {state.fieldErrors.attendanceCoordinates}
          </p>
        )}
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending || locating}>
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
