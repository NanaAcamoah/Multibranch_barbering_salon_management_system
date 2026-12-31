"use client";

import { startTransition, useActionState, useEffect, useRef, useState, useTransition } from "react";
import { AppNavigationLink } from "@/components/layout/app-navigation-link";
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
type LeaveBalance = { limit: number; used: Record<number, number> };

export function TimeOffForm({
  today,
  owner,
  staff,
  ownBalance,
  requestId,
  version,
  original,
  back,
}: {
  today: string;
  owner: boolean;
  staff?: { id: string; name: string; initials: string; number: number; balance: LeaveBalance }[];
  ownBalance?: LeaveBalance;
  requestId?: string;
  version?: string;
  original?: { id: string; start: string; end: string; reason: string; version: string };
  back?: string;
}) {
  const [kind, setKind] = useState("LEAVE");
  const [start, setStart] = useState(original?.start ?? today);
  const [end, setEnd] = useState(original?.end ?? today);
  const [worker, setWorker] = useState("choose");
  const [reason, setReason] = useState(original?.reason ?? "");
  const started = original && original.start < today;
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
  const balance = owner ? staff?.find((w) => w.id === worker)?.balance : ownBalance;
  const year = Number((start || today).slice(0, 4));
  const used = balance?.used[year] ?? 0;
  const remaining = balance && Math.max(0, balance.limit - used);
  return (
    <form
      action={submit}
      onSubmit={(event) => {
        if (requestId) return;
        // A form action resets the staff and time-off selects even after a preview.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => submit(data));
      }}
      className="space-y-3"
      data-unsaved-changes={!requestId && (changed || preview || pending) ? "" : undefined}
      onChange={() => setChanged(true)}
    >
      <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        {requestId ? (
          <>
            <input type="hidden" name="requestId" value={requestId} />
            <input type="hidden" name="version" value={version} />
          </>
        ) : (
          <>
            {original ? (
              <>
                <input type="hidden" name="editId" value={original.id} />
                <input type="hidden" name="version" value={original.version} />
                <input
                  type="hidden"
                  name="returnView"
                  value={back === "/attendance?view=pending" ? "pending" : "leave"}
                />
              </>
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
              </>
            )}
            {balance && kind === "LEAVE" && (
              <div
                role="status"
                className="bg-muted space-y-1 rounded-lg p-3 text-sm sm:col-span-2"
              >
                <strong>
                  {year} leave · {remaining} {remaining === 1 ? "day" : "days"} remaining
                </strong>
                <p>
                  {used} of {balance.limit} days used, including approved leave for future dates.
                </p>
                <p className="text-muted-foreground">
                  Leave resets on 1 January. Unused days do not carry over.
                </p>
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="leave-start">Start date</Label>
              <Input
                id="leave-start"
                className="min-h-11"
                name="start"
                type="date"
                min={started ? undefined : today}
                readOnly={started}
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
                min={started ? today : start}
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
            <strong>Time off review</strong>
            <p>{preview}</p>
            <input type="hidden" name="preview" value={preview} />
          </div>
        )}
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button className="min-h-11" type="submit" name="decision" value="APPROVED">
            {pending
              ? "Checking…"
              : preview
                ? original
                  ? "Save changes"
                  : owner
                    ? "Approve time off"
                    : "Send request"
                : requestId
                  ? "Review for approval"
                  : original
                    ? "Review changes"
                    : "Review time off"}
          </Button>
          {original && back && !pending && (
            <Button className="min-h-11" variant="outline" asChild>
              <AppNavigationLink href={back}>Cancel</AppNavigationLink>
            </Button>
          )}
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

// Compare consecutive fixes locally. Only the server checks the shop boundary.
function nearbyReadings(a: GeolocationCoordinates, b: GeolocationCoordinates, radius: number) {
  const longitudeScale = Math.cos((a.latitude * Math.PI) / 180);
  return (
    Math.hypot(a.latitude - b.latitude, (a.longitude - b.longitude) * longitudeScale) * 111_195 <=
    radius
  );
}

function readClockLocation(
  geolocation: Geolocation,
  radius: number,
  timeout: number,
  signal: AbortSignal,
) {
  return new Promise<GeolocationCoordinates | { error: string } | undefined>((resolve) => {
    let previous: GeolocationCoordinates | undefined;
    let best: GeolocationCoordinates | undefined;
    let stable: GeolocationCoordinates | undefined;
    let active = true;
    const cancel = () => finish();
    function finish(result?: GeolocationCoordinates | { error: string }) {
      if (!active) return;
      active = false;
      geolocation.clearWatch(watchId);
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      resolve(result);
    }
    const watchId = geolocation.watchPosition(
      ({ coords }) => {
        if (
          !active ||
          !(Math.abs(coords.latitude) <= 90 && Math.abs(coords.longitude) <= 180) ||
          !Number.isFinite(coords.accuracy) ||
          coords.accuracy <= 0
        )
          return;
        if (!best || coords.accuracy <= best.accuracy) best = coords;
        if (previous && nearbyReadings(previous, coords, radius)) {
          const candidate = previous.accuracy < coords.accuracy ? previous : coords;
          if (!stable || candidate.accuracy <= stable.accuracy) stable = candidate;
          if (previous.accuracy <= radius && coords.accuracy <= radius) finish(candidate);
        }
        previous = coords;
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          finish({ error: "Allow location access for this site and try again." });
        }
      },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    // Some browsers provide only one fix while the phone is stationary.
    const timer = setTimeout(() => finish(stable ?? best), timeout);
    signal.addEventListener("abort", cancel);
  });
}

export async function verifyClockLocation(
  geolocation: Geolocation,
  radius: number,
  signal: AbortSignal,
  onRetry: () => void,
): Promise<AttendanceState> {
  const unavailable = { error: "We couldn’t verify your location. Please try again." };
  // Start a fresh watch for the retry so an earlier outlier cannot win twice.
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal.aborted) return {};
    const retry = attempt === 1;
    if (retry) onRetry();
    let reading;
    try {
      reading = await readClockLocation(geolocation, radius, retry ? 14_000 : 6_000, signal);
    } catch {
      return unavailable;
    }
    if (signal.aborted) return {};
    if (reading) {
      if ("error" in reading) return reading;
      try {
        const result = await clockIn(reading.latitude, reading.longitude);
        if (!result.retryLocation || signal.aborted) return result;
        if (retry) return reading.accuracy <= radius ? result : unavailable;
      } catch {
        return { error: "Could not reach the server. Try again." };
      }
    }
  }
  return unavailable;
}

export function ClockForm({ attendanceRadiusMeters }: { attendanceRadiusMeters: number }) {
  const [state, setState] = useState<AttendanceState>({});
  const [pending, startTransition] = useTransition();
  const [improving, setImproving] = useState(false);
  const locationRequest = useRef<AbortController | null>(null);

  useEffect(() => () => locationRequest.current?.abort(), []);

  function requestLocation() {
    if (locationRequest.current) return;
    const geolocation = navigator.geolocation;
    if (!geolocation) {
      setState({
        error:
          "Location is unavailable in this browser. Try another browser or contact your manager.",
      });
      return;
    }
    const request = new AbortController();
    locationRequest.current = request;
    setState({});
    setImproving(false);
    startTransition(async () => {
      const result = await verifyClockLocation(
        geolocation,
        attendanceRadiusMeters,
        request.signal,
        () => setImproving(true),
      );
      locationRequest.current = null;
      if (!request.signal.aborted) setState(result);
    });
  }

  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground text-sm">
        Allow location access to clock in at any active shop. Stay near the shop entrance while we
        check your location. This can take up to 20 seconds.
      </p>
      <Button
        type="button"
        className="min-h-11 justify-self-start"
        onClick={requestLocation}
        disabled={pending}
        aria-live="polite"
      >
        {pending
          ? improving
            ? "Improving location accuracy…"
            : "Verifying your location…"
          : "Clock in"}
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
