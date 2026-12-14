"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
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
import { type AttendanceState, clockIn, requestCorrection, reviewCorrection } from "./actions";

type BranchOption = { id: string; name: string };

function Feedback({ error, success }: AttendanceState) {
  return (
    <>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="text-sm">
          {success}
        </p>
      )}
    </>
  );
}

function BranchSelect({
  id,
  options,
  value,
  onValueChange,
  disabled,
}: {
  id: string;
  options: BranchOption[];
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Branch</Label>
      <Select
        name="branchId"
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        required
      >
        <SelectTrigger id={id} className="min-h-11 w-full">
          <SelectValue placeholder="Choose a branch" />
        </SelectTrigger>
        <SelectContent>
          {options.map((branch) => (
            <SelectItem key={branch.id} value={branch.id}>
              {branch.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function ClockInForm({
  options,
  maxAccuracyMeters,
}: {
  options: BranchOption[];
  maxAccuracyMeters: number;
}) {
  const [branchId, setBranchId] = useState(options.length === 1 ? options[0].id : "");
  const [state, setState] = useState<AttendanceState>({});
  const [pending, startTransition] = useTransition();
  const cancelLocation = useRef<(() => void) | null>(null);

  useEffect(() => () => cancelLocation.current?.(), []);

  function requestLocation() {
    const geolocation = navigator.geolocation;
    if (!geolocation) {
      setState({
        error: "Location is unavailable in this browser. You can request a correction below.",
      });
      return;
    }
    setState({});
    startTransition(async () => {
      const result = await new Promise<GeolocationCoordinates | { error: string } | null>(
        (resolve) => {
          let bestAccuracy = Infinity;
          let active = true;
          const finish = (result: GeolocationCoordinates | { error: string } | null) => {
            if (!active) return;
            active = false;
            geolocation.clearWatch(watchId);
            window.clearTimeout(timer);
            cancelLocation.current = null;
            resolve(result);
          };
          const watchId = geolocation.watchPosition(
            ({ coords }) => {
              if (!active || !Number.isFinite(coords.accuracy) || coords.accuracy < 0) return;
              bestAccuracy = Math.min(bestAccuracy, coords.accuracy);
              if (coords.accuracy <= maxAccuracyMeters) finish(coords);
            },
            (error) => {
              if (error.code === error.PERMISSION_DENIED) {
                finish({
                  error:
                    "Allow this site to use your precise location in your phone’s settings, then try again.",
                });
              }
            },
            { enableHighAccuracy: true, maximumAge: 0 },
          );
          const timer = window.setTimeout(() => {
            finish({
              error: Number.isFinite(bestAccuracy)
                ? `Your best location reading was accurate to about ${Math.ceil(bestAccuracy)} metres. Check that precise location is enabled and try at the shop entrance, or request a missed check-in below.`
                : "Your phone couldn’t find your location. Check that location is enabled and try again, or request a missed check-in below.",
            });
          }, 20_000);
          cancelLocation.current = () => finish(null);
        },
      );
      if (!result) return;
      if ("error" in result) {
        setState(result);
        return;
      }
      const { latitude, longitude, accuracy } = result;
      try {
        setState(await clockIn(branchId, latitude, longitude, accuracy));
      } catch {
        setState({ error: "Could not reach the server. Try again." });
      }
    });
  }

  return (
    <div className="grid gap-4">
      <BranchSelect
        id="clock-in-branch"
        options={options}
        value={branchId}
        onValueChange={setBranchId}
        disabled={pending}
      />
      <p className="text-muted-foreground text-sm">
        Allow precise location on your phone. The check can take up to 20 seconds.
      </p>
      <Button
        type="button"
        className="min-h-11 justify-self-start"
        onClick={requestLocation}
        disabled={!branchId || pending}
      >
        {pending ? "Checking location…" : "Clock in"}
      </Button>
      <Feedback {...state} />
    </div>
  );
}

export function CorrectionForm({ options }: { options: BranchOption[] }) {
  const [branchId, setBranchId] = useState(options.length === 1 ? options[0].id : "");
  const [arrivedAt, setArrivedAt] = useState("");
  const [reason, setReason] = useState("");
  const [state, submit, pending] = useActionState(
    async (previous: AttendanceState, data: FormData) => {
      const result = await requestCorrection(previous, data);
      if (result.success) {
        setArrivedAt("");
        setReason("");
      }
      return result;
    },
    {},
  );

  return (
    <form action={submit} className="mt-4 grid gap-4">
      <BranchSelect
        id="correction-branch"
        options={options}
        value={branchId}
        onValueChange={setBranchId}
      />
      <div className="grid gap-2">
        <Label htmlFor="arrival-time">Arrival date and time (Ghana time)</Label>
        <Input
          id="arrival-time"
          name="arrivedAt"
          type="datetime-local"
          required
          value={arrivedAt}
          onChange={(event) => setArrivedAt(event.target.value)}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="correction-reason">Why did you miss check-in?</Label>
        <Textarea
          id="correction-reason"
          name="reason"
          required
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </div>
      <Button
        type="submit"
        variant="outline"
        className="min-h-11 justify-self-start"
        disabled={!branchId || pending}
      >
        {pending ? "Sending…" : "Send request"}
      </Button>
      <Feedback {...state} />
    </form>
  );
}

export function ReviewCorrection({ id }: { id: string }) {
  const [state, submit, pending] = useActionState(reviewCorrection.bind(null, id), {});
  return (
    <form action={submit} className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          name="decision"
          value="APPROVED"
          className="min-h-11"
          disabled={pending}
        >
          Approve
        </Button>
        <Button
          type="submit"
          name="decision"
          value="REJECTED"
          variant="outline"
          className="min-h-11"
          disabled={pending}
        >
          Reject
        </Button>
      </div>
      <Feedback {...state} />
    </form>
  );
}
