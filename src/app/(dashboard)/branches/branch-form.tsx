"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type BranchFormState, saveBranchDetails } from "./actions";
import {
  type BranchCoordinates,
  type BranchMapView,
  BranchLocationMap,
  equatorialCircumferenceMeters,
} from "./branch-location-map";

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
  { status: "idle" | "pending" | "captured" } | { status: "map"; message: string };

const setupAccuracyMeters = 50;
const captureTimeoutMs = 20_000;
const ghanaMapView: BranchMapView = { latitude: 7.95, longitude: -1.02, zoom: 6 };

export function BranchForm({
  branchId = null,
  initialValues = emptyValues,
  attendanceRadiusMeters,
}: {
  branchId?: string | null;
  initialValues?: BranchFormValues;
  attendanceRadiusMeters: number;
}) {
  const [state, submit, pending] = useActionState<BranchFormState, FormData>(
    saveBranchDetails.bind(null, branchId),
    {},
  );
  const [values, setValues] = useState(initialValues);
  const [locationCapture, setLocationCapture] = useState<LocationCapture>({ status: "idle" });
  const [mapView, setMapView] = useState<BranchMapView | null>(null);
  const [phoneLocation, setPhoneLocation] = useState<GeolocationCoordinates>();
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

  function fillCoordinates(coords: BranchCoordinates) {
    setValues((current) => ({
      ...current,
      attendanceLatitude: coords.latitude.toFixed(6),
      attendanceLongitude: coords.longitude.toFixed(6),
    }));
    setLocationCapture({ status: "captured" });
  }

  function openMap(message = "", hint?: GeolocationCoordinates) {
    stopCapture.current?.();
    if (hint) {
      setPhoneLocation(hint);
      // Give the reported accuracy radius room on a phone-sized map.
      const zoom = Math.floor(Math.log2(equatorialCircumferenceMeters / (4 * hint.accuracy)));
      setMapView({
        latitude: hint.latitude,
        longitude: hint.longitude,
        zoom: Math.max(3, Math.min(17, zoom)),
      });
    } else if (selectedCoordinates) {
      setMapView({ ...selectedCoordinates, zoom: 17 });
    } else {
      setMapView(ghanaMapView);
    }
    setLocationCapture({ status: "map", message });
  }

  function captureLocation(fillShopLocation: boolean) {
    const geolocation = navigator.geolocation;
    setPhoneLocation(undefined);
    if (!geolocation) {
      openMap("This browser couldn’t access your location.");
      return;
    }

    setMapView(null);
    setLocationCapture({ status: "pending" });
    let best: GeolocationCoordinates | undefined;
    let active = true;
    const watchId = geolocation.watchPosition(
      ({ coords }) => {
        if (!active) return;
        if (!best || coords.accuracy < best.accuracy) best = coords;
        if (coords.accuracy <= setupAccuracyMeters) {
          openMap("", coords);
          if (fillShopLocation) fillCoordinates(coords);
        }
      },
      (error) => {
        if (!active || error.code !== error.PERMISSION_DENIED) return;
        openMap("This browser couldn’t access your location.", best);
      },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    const timer = window.setTimeout(() => {
      openMap(
        best
          ? "Your phone’s location is approximate. Use nearby roads or landmarks to confirm the shop entrance."
          : "Your phone couldn’t find your location. Find the shop using nearby roads or landmarks.",
        best,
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
      <fieldset className="grid gap-3" aria-describedby="attendance-location-help">
        <legend className="mb-2 text-sm font-medium">Attendance location (optional)</legend>
        <p id="attendance-location-help" className="text-muted-foreground text-sm">
          Use your current location when you’re at the shop, or choose the shop entrance on the map.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={locating || pending}
            onClick={() => captureLocation(!mapView)}
          >
            {locating ? "Finding location…" : mapView ? "Show my location" : "Use current location"}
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
            Shop pin set. Check that it marks the entrance, then save the branch.
          </p>
        )}
        {mapView && locationCapture.status === "map" && locationCapture.message && (
          <p role="status" className="text-muted-foreground text-sm">
            {locationCapture.message}
          </p>
        )}
        {mapView && (
          <BranchLocationMap
            initialView={mapView}
            selected={selectedCoordinates}
            phoneLocation={phoneLocation}
            checkInRadiusMeters={attendanceRadiusMeters}
            disabled={pending}
            onSelect={fillCoordinates}
          />
        )}
        <details open={state.fieldErrors?.attendanceCoordinates ? true : undefined}>
          <summary className="text-muted-foreground focus-visible:ring-ring w-fit cursor-pointer rounded-sm text-sm focus-visible:ring-2 focus-visible:outline-none">
            Enter coordinates manually
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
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
                    state.fieldErrors?.attendanceCoordinates
                      ? "attendance-location-error"
                      : undefined
                  }
                  onChange={(event) => {
                    setValues({ ...values, [name]: event.target.value });
                    setLocationCapture({ status: "idle" });
                  }}
                />
              </div>
            ))}
          </div>
        </details>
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
