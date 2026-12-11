import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import Image from "next/image";
import { Suspense } from "react";
import { SyncStaffAccount } from "./(onboarding)/sync-staff-account";

export default function Home() {
  return (
    <main className="bg-card text-card-foreground grid min-h-svh lg:grid-cols-2">
      <section
        aria-labelledby="staff-portal-title"
        className="flex items-center px-6 py-10 sm:px-12 sm:py-16 lg:col-start-2 lg:row-start-1"
      >
        <div className="mx-auto w-full max-w-sm">
          <Image
            src="/images/logo.png"
            alt="EDDGIMA Hair Studios"
            width={88}
            height={88}
            className="mx-auto rounded-md"
          />

          <h1
            id="staff-portal-title"
            className="mt-8 text-center text-2xl font-semibold tracking-tight"
          >
            Staff portal
          </h1>

          <Suspense>
            <Show when="signed-out">
              <p className="text-muted-foreground mt-2 text-center text-sm leading-relaxed">
                Sign in to your EDDGIMA staff account.
              </p>

              <div className="mt-8 grid gap-3">
                <SignInButton mode="modal">
                  <button
                    type="button"
                    className="bg-primary text-primary-foreground focus-visible:outline-ring min-h-11 w-full rounded-md px-4 py-2 text-sm font-medium hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    Sign in
                  </button>
                </SignInButton>

                <div className="border-border mt-2 grid gap-3 border-t pt-5">
                  <p className="text-muted-foreground text-sm">New to the team?</p>
                  <SignUpButton mode="modal">
                    <button
                      type="button"
                      className="border-input hover:bg-muted focus-visible:outline-ring min-h-11 w-full rounded-md border px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      Create account
                    </button>
                  </SignUpButton>
                </div>
              </div>
            </Show>

            <Show when="signed-in">
              <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                You’re signed in. Open your account menu to manage your profile or sign out.
              </p>
              <div className="mt-6 flex min-h-11 items-center">
                <UserButton />
              </div>
              <SyncStaffAccount />
            </Show>
          </Suspense>
        </div>
      </section>

      <div className="bg-muted border-border relative hidden lg:col-start-1 lg:row-start-1 lg:block lg:border-r">
        <Image
          src="/images/auth.jpeg"
          alt=""
          fill
          sizes="50vw"
          className="object-cover object-[center_65%]"
        />
      </div>
    </main>
  );
}
