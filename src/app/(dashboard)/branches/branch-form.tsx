"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type BranchFormState, lookupBranchAddress, saveBranchDetails } from "./actions";
import {
  type BranchCoordinates,
  type BranchMapView,
  BranchLocationMap,
} from "./branch-location-map";

const fields = [
  { name: "name", label: "Branch name", type: "text" },
  { name: "code", label: "Branch code", type: "text" },
  { name: "contactNumber", label: "Contact number", type: "tel" },
] as const;

type BranchFormValues = Record<
  | (typeof fields)[number]["name"]
  | "location"
  | "description"
  | "attendanceLatitude"
  | "attendanceLongitude",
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
  | { status: "idle" | "pending" }
  | { status: "captured"; accuracy?: number }
  | { status: "error"; message: string };

const setupAccuracyMeters = 50;
const captureTimeoutMs = 20_000;
const formatMetres = new Intl.NumberFormat("en-GH", {
  style: "unit",
  unit: "meter",
  unitDisplay: "long",
  maximumFractionDigits: 0,
});
const ghanaMapView: BranchMapView = { latitude: 7.95, longitude: -1.02, zoom: 6 };

export function BranchForm({
  branchId = null,
  initialValues = emptyValues,
  attendanceRadiusMeters,
  canLookupAddress,
}: {
  branchId?: string | null;
  initialValues?: BranchFormValues;
  attendanceRadiusMeters: number;
  canLookupAddress: boolean;
}) {
  const [state, submit, pending] = useActionState<BranchFormState, FormData>(
    saveBranchDetails.bind(null, branchId),
    {},
  );
  const [values, setValues] = useState(initialValues);
  const [locationCapture, setLocationCapture] = useState<LocationCapture>({ status: "idle" });
  const [mapView, setMapView] = useState<BranchMapView | null>(null);
  const [lookingUpAddress, setLookingUpAddress] = useState(false);
  const addressLookup = useRef(0);
  const stopCapture = useRef<(() => void) | null>(null);
  const locating = locationCapture.status === "pending";
  const latitude = Number(values.attendanceLatitude);
  const longitude = Number(values.attendanceLongitude);
  const selectedCoordinates =
    values.attendanceLatitude &&
    values.attendanceLongitude &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
      ? { latitude, longitude }
      : undefined;
  const coordinateError = !selectedCoordinates && state.fieldErrors?.attendanceCoordinates;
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

  function fillCoordinates(coords: BranchCoordinates, accuracy?: number) {
    const attendanceLatitude = coords.latitude.toFixed(6);
    const attendanceLongitude = coords.longitude.toFixed(6);
    const samePin =
      latitude === Number(attendanceLatitude) && longitude === Number(attendanceLongitude);
    setLocationCapture({ status: "captured", accuracy });
    if (selectedCoordinates && samePin) return;

    setValues((current) => ({
      ...current,
      location: selectedCoordinates ? "" : current.location,
      attendanceLatitude,
      attendanceLongitude,
    }));

    if (canLookupAddress) {
      const request = ++addressLookup.current;
      setLookingUpAddress(true);
      void lookupBranchAddress(Number(attendanceLatitude), Number(attendanceLongitude))
        .catch(() => null)
        .then((address) => {
          if (request !== addressLookup.current) return;
          if (address) setValues((current) => ({ ...current, location: address }));
          setLookingUpAddress(false);
        });
    }
  }

  function openMap(message?: string) {
    stopCapture.current?.();
    setMapView(selectedCoordinates ? { ...selectedCoordinates, zoom: 17 } : ghanaMapView);
    if (message) setLocationCapture({ status: "error", message });
    else if (locating) setLocationCapture({ status: "idle" });
  }

  function captureLocation() {
    const geolocation = navigator.geolocation;
    if (!geolocation) {
      openMap("Location is unavailable in this browser. Try another browser or choose on the map.");
      return;
    }

    setMapView(null);
    setLocationCapture({ status: "pending" });
    let best: GeolocationCoordinates | undefined;
    let active = true;

    function applyReading(coords: GeolocationCoordinates) {
      stopCapture.current?.();
      fillCoordinates(coords, coords.accuracy);
    }

    const watchId = geolocation.watchPosition(
      ({ coords }) => {
        if (
          !active ||
          !Number.isFinite(coords.accuracy) ||
          coords.accuracy < 0 ||
          !(Math.abs(coords.latitude) <= 90 && Math.abs(coords.longitude) <= 180)
        ) {
          return;
        }
        if (!best || coords.accuracy < best.accuracy) best = coords;
        if (coords.accuracy <= setupAccuracyMeters) applyReading(coords);
      },
      (error) => {
        if (!active || error.code !== error.PERMISSION_DENIED) return;
        openMap("Allow location access and try again, or choose the shop on the map.");
      },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    const timer = window.setTimeout(() => {
      if (best) applyReading(best);
      else
        openMap(
          "Couldn’t find your location. Try again at the shop entrance or choose on the map.",
        );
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
      <fieldset
        className="grid gap-3"
        aria-describedby={
          coordinateError
            ? "attendance-location-help attendance-location-error"
            : "attendance-location-help"
        }
      >
        <legend className="mb-2 text-sm font-medium">Shop location</legend>
        <p id="attendance-location-help" className="text-muted-foreground text-sm">
          At the shop? Use your location, then save the branch. The map is optional.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={locating || pending}
            onClick={captureLocation}
          >
            {locating ? "Finding location…" : "Use my location"}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            aria-expanded={Boolean(mapView)}
            disabled={pending}
            onClick={() => (mapView ? setMapView(null) : openMap())}
          >
            {mapView ? "Close map" : "Choose on map"}
          </Button>
        </div>
        {locationCapture.status === "captured" && (
          <p role="status" className="text-sm">
            {locationCapture.accuracy === undefined
              ? "Shop location selected on the map."
              : `Shop location set from your device with an estimated accuracy of ${formatMetres.format(Math.ceil(locationCapture.accuracy))}.`}
            {locationCapture.accuracy !== undefined &&
              locationCapture.accuracy > setupAccuracyMeters && (
                <span className="text-status-warning-fg bg-status-warning-bg mt-2 block rounded-md p-2">
                  This estimate could put staff outside the {attendanceRadiusMeters}-metre check-in
                  area. For better accuracy, try again at the shop entrance before saving.
                </span>
              )}
          </p>
        )}
        {locationCapture.status === "error" && (
          <p role="status" className="text-muted-foreground text-sm">
            {locationCapture.message}
          </p>
        )}
        {mapView && (
          <BranchLocationMap
            initialView={mapView}
            selected={selectedCoordinates}
            checkInRadiusMeters={attendanceRadiusMeters}
            disabled={pending}
            onSelect={fillCoordinates}
          />
        )}
        <input type="hidden" name="attendanceLatitude" value={values.attendanceLatitude} />
        <input type="hidden" name="attendanceLongitude" value={values.attendanceLongitude} />
        {(selectedCoordinates || initialValues.location) && (
          <>
            <p role="status" className="text-muted-foreground text-sm">
              {lookingUpAddress
                ? "Looking up the address…"
                : values.location || "You can save this location without a street address."}
            </p>
            <details>
              <summary className="text-muted-foreground focus-visible:ring-ring w-fit cursor-pointer rounded-sm text-sm focus-visible:ring-2 focus-visible:outline-none">
                Edit address (optional)
              </summary>
              <div className="mt-3 grid gap-2">
                <Label htmlFor="location">Street address or landmark</Label>
                <Input
                  id="location"
                  name="location"
                  value={values.location}
                  onChange={(event) => {
                    addressLookup.current++;
                    setLookingUpAddress(false);
                    setValues({ ...values, location: event.target.value });
                  }}
                />
              </div>
            </details>
            {canLookupAddress && (
              <p className="text-muted-foreground text-xs">
                Address lookup powered by{" "}
                <a className="underline" href="https://www.geoapify.com/">
                  Geoapify
                </a>
                {" · "}
                <a className="underline" href="https://www.openstreetmap.org/copyright">
                  © OpenStreetMap contributors
                </a>
              </p>
            )}
          </>
        )}
        {coordinateError && (
          <p id="attendance-location-error" role="alert" className="text-destructive text-sm">
            {coordinateError}
          </p>
        )}
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending || locating || lookingUpAddress}>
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
