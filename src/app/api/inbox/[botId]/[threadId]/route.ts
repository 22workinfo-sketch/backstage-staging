import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { inboxRequest, readPayload } from "@/lib/inbox/http";
import { getThreadEtag, matchesEtag, readThread, queueReply, changeThread, syncThreadProfile, deleteInboxMessage } from "@/lib/inbox/threads";
import { InboxError } from "@/lib/inbox/access";
import { getStorageProvider } from "@/lib/storage";

type Context = { params: { botId: string; threadId: string } };
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: Context) {
  return inboxRequest(req, async user => {
    const before = req.nextUrl.searchParams.get("before");
    const etag = await getThreadEtag(user, params.botId, params.threadId, before);
    if (etag && matchesEtag(req.headers.get("if-none-match"), etag)) {
      return new NextResponse(null, {
        status: 304,
        headers: { ETag: etag, "Cache-Control": "no-store" },
      });
    }
    const data = await readThread(user, params.botId, params.threadId, before);
    return NextResponse.json(data, {
      headers: etag ? { ETag: etag, "Cache-Control": "no-store" } : { "Cache-Control": "no-store" },
    });
  });
}

export async function POST(req: NextRequest, { params }: Context) {
  return inboxRequest(req, async user => {
    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const body = (formData.get("body") as string) || "";
      const clientKey = (formData.get("clientKey") as string) || randomUUID();
      const file = formData.get("file") as File | null;
      const replyToId = formData.get("replyToId") as string | null;
      const replyToText = formData.get("replyToText") as string | null;
      const replyToSender = formData.get("replyToSender") as string | null;

      let attachment: { attachmentId: string; attachmentName: string } | undefined = undefined;
      if (file && file.size > 0) {
        if (file.size > 20 * 1024 * 1024) {
          throw new InboxError(400, "File exceeds maximum size of 20 MB.");
        }
        const storage = getStorageProvider();
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const storageKey = `inbox/${randomUUID()}_${safeName}`;
        const buffer = Buffer.from(await file.arrayBuffer());
        await storage.putObject(storageKey, buffer, file.type || "application/octet-stream");
        attachment = {
          attachmentId: storageKey,
          attachmentName: file.name,
        };
      }

      const replyTo = replyToId ? { id: replyToId, text: replyToText || undefined, sender: replyToSender || undefined } : undefined;
      const receipt = await queueReply(user, params.botId, params.threadId, body, clientKey, attachment, replyTo);
      return NextResponse.json(receipt, { status: 202 });
    }

    const { body, clientKey, replyToId, replyToText, replyToSender } = await readPayload(req);
    const replyTo = replyToId ? { id: String(replyToId), text: typeof replyToText === "string" ? replyToText : undefined, sender: typeof replyToSender === "string" ? replyToSender : undefined } : undefined;
    const receipt = await queueReply(user, params.botId, params.threadId, body, clientKey, undefined, replyTo);
    return NextResponse.json(receipt, { status: 202 });
  });
}

export async function PATCH(req: NextRequest, { params }: Context) {
  return inboxRequest(req, async user => {
    const { action, messageId, name, emoji } = await readPayload(req);
    if (action === "syncProfile") {
      const result = await syncThreadProfile(user, params.botId, params.threadId);
      return NextResponse.json({ ok: true, ...result });
    }
    if (action === "deleteMessage") {
      const result = await deleteInboxMessage(user, params.botId, params.threadId, messageId);
      return NextResponse.json({ ok: true, ...result });
    }
    await changeThread(user, params.botId, params.threadId, action, messageId, name, emoji);
    return NextResponse.json({ ok: true });
  });
}
