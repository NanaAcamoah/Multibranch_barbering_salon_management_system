import { verifyWebhook } from "@clerk/nextjs/webhooks";
import type { NextRequest } from "next/server";
import { syncClerkUser } from "@/server/auth/sync-clerk-user";

export async function POST(request: NextRequest) {
  const signingSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;

  if (!signingSecret) {
    console.error("The Clerk webhook signing secret is missing.");
    return new Response("Webhook unavailable", { status: 503 });
  }

  let event;
  try {
    event = await verifyWebhook(request, { signingSecret });
  } catch {
    return new Response("Invalid webhook signature", { status: 400 });
  }

  if (event.type === "user.created") {
    const clerkUserId = event.data?.id;

    if (typeof clerkUserId !== "string" || !clerkUserId.trim()) {
      return new Response("Missing Clerk user ID", { status: 400 });
    }

    try {
      await syncClerkUser(clerkUserId, event.data.external_id ?? null);
    } catch {
      console.error("Could not synchronize a Clerk user from the webhook.");
      return new Response("User synchronization unavailable", { status: 503 });
    }
  }

  return new Response(null, { status: 204 });
}
