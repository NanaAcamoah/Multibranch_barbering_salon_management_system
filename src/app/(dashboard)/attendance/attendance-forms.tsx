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
import { Choice } from "../workers/compensation-fields";
import { formatWorkerId } from "../workers/worker-id";
import {
  type AttendanceState,
  timeOffAction,
  clockIn,
  requestCorrection,
  reviewCorrection,
} from "./actions";

type BranchOption = { id: string; name: string };

export function TimeOffForm({
  today,
  owner,
  staff,
  requestId,
}: {
  today: string;
  owner: boolean;
  staff?: { id: string; name: string; initials: string; number: number }[];
  requestId?: string;
}) {
  const [kind, setKind] = useState("LEAVE");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [worker, setWorker] = useState("choose");
  const [reason, setReason] = useState("");
  const [changed, setChanged] = useState(false);
  const [state, submit, pending] = useActionState(
    async (previous: AttendanceState, data: FormData) => {
      const next = await timeOffAction(previous, data);
      setChanged(false);
      if (next.success) {
        setReason("");
        setStart(today);
        setEnd(today);
        setWorker("choose");
        setKind("LEAVE");
      }
      return next;
    },
    {},
  );
  const preview = changed ? undefined : state.preview;
  return (
    <form
      action={submit}
      className="space-y-3"
      data-unsaved-changes={!requestId && (changed || preview || pending) ? "" : undefined}
      onChange={() => setChanged(true)}
    >
      <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        {requestId ? (
          <input type="hidden" name="requestId" value={requestId} />
        ) : (
          <>
            {owner && (
              <Choice
                name="workerId"
                label="Staff member"
                options={{
                  choose: "Choose staff",
                  ...Object.fromEntries(
                    (staff ?? []).map((w) => [
                      w.id,
                      w.name + " · " + formatWorkerId(w.initials, w.number),
                    ]),
                  ),
                }}
                value={worker}
                onChange={(v) => {
                  setWorker(v);
                  setChanged(true);
                }}
              />
            )}
            <Choice
              name="kind"
              label="Time off"
              options={{ LEAVE: "Leave", OFF: "Off day" }}
              value={kind}
              onChange={(v) => {
                setKind(v);
                setChanged(true);
              }}
            />
            <div className="grid gap-2">
              <Label htmlFor="leave-start">Start date</Label>
              <Input
                id="leave-start"
                className="min-h-11"
                name="start"
                type="date"
                min={today}
                required
                value={start}
                onChange={(e) => {
                  const date = e.target.value;
                  setStart(date);
                  if (end < date || end === start) setEnd(date);
                }}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="leave-end">End date (inclusive)</Label>
              <Input
                id="leave-end"
                className="min-h-11"
                name="end"
                type="date"
                min={start}
                required
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="leave-reason">Reason</Label>
              <Textarea
                id="leave-reason"
                name="reason"
                maxLength={500}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </>
        )}
        {preview && (
          <div
            role="status"
            className="bg-accent text-accent-foreground space-y-1 rounded-lg p-3 text-sm wrap-anywhere sm:col-span-2"
          >
            <strong>Estimated pay</strong>
            <p>{preview}</p>
            <input type="hidden" name="preview" value={preview} />
          </div>
        )}
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button className="min-h-11" type="submit" name="decision" value="APPROVED">
            {pending
              ? "Checking…"
              : preview
                ? owner
                  ? "Approve time off"
                  : "Send request"
                : requestId
                  ? "Review for approval"
                  : "Review time off"}
          </Button>
          {requestId && (
            <Button
              className="min-h-11"
              type="submit"
              name="decision"
              value="REJECTED"
              variant="outline"
              onClick={(event) => {
                if (!window.confirm("Reject this time-off request and notify the worker?"))
                  event.preventDefault();
              }}
            >
              Reject
            </Button>
          )}
        </div>
      </fieldset>
      {!changed && <Feedback {...state} />}
    </form>
  );
}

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

export function ClockForm({ attendanceRadiusMeters }: { attendanceRadiusMeters: number }) {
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
        setState(await clockIn(latitude, longitude));
      } catch {
        setState({ error: "Could not reach the server. Try again." });
      }
    });
  }

  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground text-sm">
        Allow location access to clock in at the nearest active shop within {attendanceRadiusMeters}{" "}
        metres. You can use any branch, even if you usually work elsewhere. This can take up to 20
        seconds.
      </p>
      <Button
        type="button"
        className="min-h-11 justify-self-start"
        onClick={requestLocation}
        disabled={pending}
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
