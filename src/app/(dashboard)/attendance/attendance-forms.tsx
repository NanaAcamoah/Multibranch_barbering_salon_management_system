"use client";

import { useActionState, useState, useTransition } from "react";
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
}: {
  id: string;
  options: BranchOption[];
  value: string;
  onValueChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Branch</Label>
      <Select name="branchId" value={value} onValueChange={onValueChange} required>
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

export function ClockInForm({ options }: { options: BranchOption[] }) {
  const [branchId, setBranchId] = useState(options.length === 1 ? options[0].id : "");
  const [state, setState] = useState<AttendanceState>({});
  const [pending, startTransition] = useTransition();

  function requestLocation() {
    if (!navigator.geolocation) {
      setState({
        error: "Location is unavailable in this browser. You can request a correction below.",
      });
      return;
    }
    setState({});
    startTransition(async () => {
      let position: GeolocationPosition;
      try {
        position = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 15_000,
          });
        });
      } catch {
        setState({
          error:
            "Could not get your location. Allow location access and try again, or request a correction below.",
        });
        return;
      }
      const { latitude, longitude, accuracy } = position.coords;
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
      />
      <p className="text-muted-foreground text-sm">
        Your phone’s location is checked when you tap Clock in.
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
