"use client";

import { useRouter } from "next/navigation";
import type Pusher from "pusher-js";
import { useEffect } from "react";

export function watchLiveUpdates(channels: string[], refresh: () => void) {
  const key = process.env.NEXT_PUBLIC_PUSHER_APP_KEY;
  const cluster = process.env.NEXT_PUBLIC_PUSHER_APP_CLUSTER;
  let client: Pusher | undefined;
  let disposed = false;
  const subscribed = new Set<string>();
  let queued: number | undefined;
  let poll: number | undefined;
  let pollInterval: number | undefined;
  let midnight: number | undefined;

  function scheduleRefresh() {
    if (disposed || document.hidden || queued !== undefined) return;
    queued = window.setTimeout(() => {
      queued = undefined;
      if (disposed || document.hidden) return;
      // A background refresh must not replace an editor's version or its unsaved fields.
      if (
        window.location.pathname !== "/pos" &&
        document.querySelector("form[data-unsaved-changes]")
      )
        return;
      refresh();
    }, 250);
  }

  function schedulePoll() {
    const live = channels.length > 0 && subscribed.size === channels.length;
    const interval = live ? 300000 : 15000;
    // Connection retries must not postpone an already scheduled fallback read.
    if (!document.hidden && poll !== undefined && pollInterval === interval) return;
    window.clearTimeout(poll);
    poll = undefined;
    if (disposed || document.hidden) return;
    pollInterval = interval;
    poll = window.setTimeout(() => {
      poll = undefined;
      scheduleRefresh();
      schedulePoll();
      if (client?.connection.state === "connected") {
        for (const name of channels) {
          const channel = client.channel(name);
          if (!channel?.subscribed && !channel?.subscriptionPending) client.subscribe(name);
        }
      }
    }, interval);
  }

  function scheduleMidnight() {
    window.clearTimeout(midnight);
    if (disposed || document.hidden) return;
    const next = new Date();
    next.setUTCHours(24, 0, 0, 0);
    midnight = window.setTimeout(
      () => {
        scheduleRefresh();
        scheduleMidnight();
      },
      Math.max(1, next.getTime() - Date.now()),
    );
  }

  function resume() {
    if (document.hidden) {
      window.clearTimeout(queued);
      queued = undefined;
    } else scheduleRefresh();
    schedulePoll();
    scheduleMidnight();
  }

  function stateChanged({ current }: { current: string }) {
    subscribed.clear();
    if (current === "connected") scheduleRefresh();
    schedulePoll();
  }

  async function connect() {
    if (!key || !cluster || !channels.length) return;
    const { default: Channels } = await import("pusher-js");
    if (disposed) return;
    client = new Channels(key, {
      cluster,
      forceTLS: true,
      channelAuthorization: { endpoint: "/api/pusher/auth", transport: "ajax" },
    });
    client.connection.bind("state_change", stateChanged);
    for (const name of channels) {
      const channel = client.subscribe(name);
      channel.bind("changed", scheduleRefresh);
      channel.bind("pusher:subscription_succeeded", () => {
        subscribed.add(name);
        schedulePoll();
        if (subscribed.size === channels.length) scheduleRefresh();
      });
      channel.bind("pusher:subscription_error", () => {
        subscribed.delete(name);
        schedulePoll();
        scheduleRefresh();
      });
    }
  }

  function disconnect() {
    if (!client) return;
    client.connection.unbind("state_change", stateChanged);
    for (const name of channels) {
      client.channel(name)?.unbind_all();
      client.unsubscribe(name);
    }
    client.disconnect();
    client = undefined;
    subscribed.clear();
  }

  document.addEventListener("visibilitychange", resume);
  window.addEventListener("focus", resume);
  window.addEventListener("online", resume);
  schedulePoll();
  scheduleMidnight();
  void connect().catch(() => {
    disconnect();
    schedulePoll();
  });
  return () => {
    disposed = true;
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("focus", resume);
    window.removeEventListener("online", resume);
    window.clearTimeout(queued);
    window.clearTimeout(midnight);
    window.clearTimeout(poll);
    disconnect();
  };
}

export function LiveUpdates({ channels }: { channels: string[] }) {
  const router = useRouter();
  // Server refreshes send a new array even when permissions haven't changed.
  const scope = channels.join(",");
  useEffect(
    () => watchLiveUpdates(scope ? scope.split(",") : [], () => router.refresh()),
    [router, scope],
  );
  return null;
}
