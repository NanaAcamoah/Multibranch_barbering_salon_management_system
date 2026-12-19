import { auth } from "@clerk/nextjs/server";
import { findAccountForClerkUser } from "@/server/auth/require-active-user";
import { getBranchContext } from "@/server/services/branches";
import { liveChannels, pusherServer } from "@/server/services/realtime";

export async function POST(request: Request) {
  const denied = () => new Response(null, { status: 403 });
  if (request.headers.get("sec-fetch-site") === "cross-site") return denied();
  const data = await request.formData().catch(() => null);
  const socket = data?.get("socket_id");
  const channel = data?.get("channel_name");
  if (
    typeof socket !== "string" ||
    !/^\d{1,20}\.\d{1,20}$/.test(socket) ||
    typeof channel !== "string" ||
    channel.length > 164 ||
    data?.getAll("socket_id").length !== 1 ||
    data.getAll("channel_name").length !== 1
  )
    return new Response(null, { status: 400 });
  const { userId } = await auth();
  if (!userId) return new Response(null, { status: 401 });
  const account = await findAccountForClerkUser(userId);
  if (account?.status !== "ACTIVE" || !account.role) return denied();
  const options = channel.startsWith("private-branch-") ? (await getBranchContext()).options : [];
  if (!liveChannels({ id: account.id, role: account.role }, options).includes(channel))
    return denied();
  const server = pusherServer();
  if (!server) return new Response(null, { status: 503 });
  return Response.json(server.authorizeChannel(socket, channel), {
    headers: { "Cache-Control": "no-store" },
  });
}
