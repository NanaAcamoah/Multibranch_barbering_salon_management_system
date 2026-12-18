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
import {
  type AttendanceState,
  clockIn,
  clockOut,
  requestCorrection,
  requestDepartureCorrection,
  reviewCorrection,
} from "./actions";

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

export function ClockForm({
  attendanceRadiusMeters,
  arrival,
}: {
  attendanceRadiusMeters: number;
  arrival?: { id: string; branch: string };
}) {
  const [state, setState] = useState<AttendanceState>({});
  const [pending, startTransition] = useTransition();
  const cancelLocation = useRef<(() => void) | null>(null);

  useEffect(() => () => cancelLocation.current?.(), []);

  function requestLocation() {
    const geolocation = navigator.geolocation;
    if (!geolocation) {
      setState({
        error:
          "Location is unavailable in this browser. Try another browser or contact your manager.",
      });
      return;
    }
    setState({});
    startTransition(async () => {
      const result = await new Promise<GeolocationCoordinates | { error: string } | null>(
        (resolve) => {
          let best: GeolocationCoordinates | undefined;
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
              if (
                !active ||
                !(Math.abs(coords.latitude) <= 90 && Math.abs(coords.longitude) <= 180)
              )
                return;
              if (!best || coords.accuracy < best.accuracy) best = coords;
              if (coords.accuracy <= attendanceRadiusMeters) finish(coords);
            },
            (error) => {
              if (error.code === error.PERMISSION_DENIED) {
                finish({
                  error: "Allow location access for this site and try again.",
                });
              }
            },
            { enableHighAccuracy: true, maximumAge: 0 },
          );
          const timer = window.setTimeout(() => {
            finish(
              best ?? {
                error:
                  "Couldn’t determine your location. Move closer to the shop entrance and try again.",
              },
            );
          }, 20_000);
          cancelLocation.current = () => finish(null);
        },
      );
      if (!result) return;
      if ("error" in result) {
        setState(result);
        return;
      }
      const { latitude, longitude } = result;
      try {
        setState(
          arrival
            ? await clockOut(arrival.id, latitude, longitude)
            : await clockIn(latitude, longitude),
        );
      } catch {
        setState({ error: "Could not reach the server. Try again." });
      }
    });
  }

  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground text-sm">
        {arrival
          ? `Allow location access to clock out within ${attendanceRadiusMeters} metres of ${arrival.branch}, where you clocked in.`
          : `Allow location access to clock in at the nearest active shop within ${attendanceRadiusMeters} metres. You can use any branch, even if you usually work elsewhere.`}{" "}
        This can take up to 20 seconds.
      </p>
      <Button
        type="button"
        className="min-h-11 justify-self-start"
        onClick={requestLocation}
        disabled={pending}
      >
        {pending ? "Checking location…" : arrival ? "Clock out" : "Clock in"}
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
      <p className="text-muted-foreground text-sm">
        Choose a branch you were assigned to when you arrived. For a visit to another shop, contact
        the Super Admin.
      </p>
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

export function DepartureCorrection({
  id,
  date,
  branch,
}: {
  id: string;
  date: string;
  branch: string;
}) {
  const [time, setTime] = useState("");
  const [reason, setReason] = useState("");
  const [state, submit, pending] = useActionState(requestDepartureCorrection.bind(null, id), {});
  return (
    <details className="border-border border-t pt-3">
      <summary className="w-fit cursor-pointer text-sm font-medium">
        Request a missed clock-out
      </summary>
      <form action={submit} className="mt-4 grid gap-4">
        <p className="text-muted-foreground text-sm">
          {branch} · {date}
        </p>
        <div className="grid gap-2">
          <Label htmlFor={`departure-${id}`}>Departure time (Ghana time)</Label>
          <Input
            id={`departure-${id}`}
            name="time"
            type="time"
            required
            value={time}
            onChange={(event) => setTime(event.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`departure-reason-${id}`}>Why did you miss clock-out?</Label>
          <Textarea
            id={`departure-reason-${id}`}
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
          disabled={pending}
        >
          {pending ? "Sending…" : "Send request"}
        </Button>
        <Feedback {...state} />
      </form>
    </details>
  );
}

export function ReviewCorrection({
  id,
  departureRequestId,
}: {
  id: string;
  departureRequestId?: string;
}) {
  const [state, submit, pending] = useActionState(
    reviewCorrection.bind(null, id, departureRequestId),
    {},
  );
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
