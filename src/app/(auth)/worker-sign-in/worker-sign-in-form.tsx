"use client";

import { useSignIn } from "@clerk/nextjs";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { normalizeWorkerId } from "@/app/(dashboard)/workers/worker-id";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeWorkerAccessCode } from "./access-code";
import { checkWorkerAccessCode, resolveWorkerSignIn, setWorkerPassword } from "./actions";

type SetupFeedback = { step?: "code" | "password"; error?: string };

export function WorkerSignInForm() {
  const { signIn } = useSignIn();
  const router = useRouter();
  const [mode, setMode] = useState<"sign-in" | "setup">("sign-in");
  const [id, setId] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [verifiedAccess, setVerifiedAccess] = useState<{ id: string; code: string }>();
  const [showPassword, setShowPassword] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [signInError, signInAction, signingIn] = useActionState(
    async (_previousError: string, data: FormData) => {
      setPasswordSaved(false);
      const workerId = normalizeWorkerId(data.get("workerId"));
      const password = data.get("password");
      if (!workerId || typeof password !== "string" || !password) {
        return "Enter your worker ID and password.";
      }
      try {
        const identifier = await resolveWorkerSignIn(workerId);
        if (!identifier) return "The worker ID or password could not be verified.";
        const { error } = await signIn.password({ identifier, password });
        if (error) {
          if (isClerkAPIResponseError(error)) {
            const code = error.errors[0]?.code;
            if (code === "user_locked" || code === "too_many_requests") {
              return "Too many sign-in attempts. Wait a few minutes and try again.";
            }
            if (code === "form_password_pwned" || code === "form_password_compromised") {
              return "This password needs to be reset. Ask the Super Admin for a reset code.";
            }
          }
          return "The worker ID or password could not be verified.";
        }
        if (signIn.status !== "complete")
          return "Sign-in needs another step. Continue from the staff portal.";
        const result = await signIn.finalize({
          navigate: ({ decorateUrl }) => {
            const destination = decorateUrl("/dashboard");
            if (destination.startsWith("http")) window.location.assign(destination);
            else router.replace(destination);
          },
        });
        return result.error ? "Could not finish signing in. Try again." : "";
      } catch {
        return "Could not sign in. Try again.";
      }
    },
    "",
  );
  const [setup, setupAction, settingUp] = useActionState(
    async (_previous: SetupFeedback, data: FormData): Promise<SetupFeedback> => {
      const step = verifiedAccess ? "password" : "code";
      try {
        if (!verifiedAccess) {
          const state = await checkWorkerAccessCode(data);
          if (state.error) return { step, error: state.error };

          setVerifiedAccess({
            id: String(data.get("workerId")),
            code: String(data.get("accessCode")),
          });
          return {};
        }

        data.set("workerId", verifiedAccess.id);
        data.set("accessCode", verifiedAccess.code);
        const state = await setWorkerPassword(data);
        if (state.verifyAgain) {
          setVerifiedAccess(undefined);
          setShowPassword(false);
          return { step: "code", error: state.error };
        }
        if (state.saved) {
          setVerifiedAccess(undefined);
          setAccessCode("");
          setShowPassword(false);
          setPasswordSaved(true);
          setMode("sign-in");
        }
        return { step, error: state.error };
      } catch {
        return {
          step,
          error:
            step === "code"
              ? "Could not check the code. Try again."
              : "Could not save the password. Try again.",
        };
      }
    },
    {},
  );
  const settingPassword = mode === "setup";
  const checkingCode = settingPassword && !verifiedAccess;
  const enteringPassword = settingPassword && Boolean(verifiedAccess);
  const setupStep = checkingCode ? "code" : "password";
  const error = settingPassword
    ? setup.step === setupStep
      ? setup.error
      : undefined
    : passwordSaved
      ? ""
      : signInError;
  const pending = signingIn || settingUp;
  const submitLabel = checkingCode ? "Verify code" : enteringPassword ? "Save password" : "Sign in";
  const pendingLabel = checkingCode ? "Verifying…" : enteringPassword ? "Saving…" : "Signing in…";

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm" aria-live="polite">
        {checkingCode
          ? "Enter your worker ID and the code from the Super Admin."
          : enteringPassword
            ? "Code verified. Create a new password."
            : "Sign in with your worker ID and password."}
      </p>
      {passwordSaved && !settingPassword && (
        <p
          role="status"
          className="bg-status-success-bg text-status-success-fg rounded-md p-3 text-sm"
        >
          Code verified and password saved. You can sign in now.
        </p>
      )}
      <form
        key={submitLabel}
        action={settingPassword ? setupAction : signInAction}
        className="space-y-4"
      >
        {!enteringPassword && (
          <div className="space-y-2">
            <Label htmlFor="workerId">Worker ID</Label>
            <Input
              id="workerId"
              name="workerId"
              autoComplete="username"
              placeholder="EHS-IT-01"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={129}
              required
              value={id}
              onChange={(event) => setId(event.target.value)}
            />
          </div>
        )}
        {checkingCode && (
          <div className="space-y-2">
            <Label htmlFor="accessCode">Activation or reset code</Label>
            <Input
              id="accessCode"
              name="accessCode"
              autoComplete="one-time-code"
              autoCapitalize="characters"
              placeholder="K7MR-9X5D-Q38H"
              aria-describedby="worker-code-help"
              spellCheck={false}
              maxLength={64}
              value={accessCode}
              onChange={(event) => setAccessCode(event.target.value)}
              required
            />
            <p id="worker-code-help" aria-live="polite" className="text-muted-foreground text-sm">
              {normalizeWorkerAccessCode(accessCode)
                ? "Code format looks right. Select Verify code to continue."
                : "Enter the 12-character code. Spaces and dashes are optional."}
            </p>
          </div>
        )}
        {!checkingCode && (
          <div className="space-y-2">
            <Label htmlFor="password">{settingPassword ? "New password" : "Password"}</Label>
            {settingPassword && (
              <p id="worker-password-help" className="text-muted-foreground text-sm">
                Use 8 to 64 characters.
              </p>
            )}
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete={settingPassword ? "new-password" : "current-password"}
                aria-describedby={settingPassword ? "worker-password-help" : undefined}
                minLength={settingPassword ? 8 : undefined}
                maxLength={settingPassword ? 64 : undefined}
                className="h-10 pr-10"
                required
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-muted-foreground absolute inset-y-0 right-1 my-auto"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-controls={settingPassword ? "password confirmPassword" : "password"}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </Button>
            </div>
          </div>
        )}
        {enteringPassword && (
          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Confirm new password</Label>
            <Input
              id="confirmPassword"
              name="confirmPassword"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              minLength={8}
              maxLength={64}
              required
            />
          </div>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button
          type="submit"
          className="w-full"
          disabled={pending || (!settingPassword && !signIn)}
        >
          {pending ? pendingLabel : submitLabel}
        </Button>
      </form>
      <Button
        type="button"
        variant="link"
        className="px-0"
        disabled={pending}
        onClick={() => {
          setPasswordSaved(false);
          setShowPassword(false);
          if (enteringPassword) {
            setVerifiedAccess(undefined);
            return;
          }
          setAccessCode("");
          setMode(settingPassword ? "sign-in" : "setup");
        }}
      >
        {enteringPassword
          ? "Change worker ID or code"
          : settingPassword
            ? "Back to sign-in"
            : "Set up or reset your password"}
      </Button>
    </div>
  );
}
