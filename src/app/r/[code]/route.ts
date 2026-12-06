import { NextRequest, NextResponse } from "next/server";
import { recordPostLinkClick } from "@/lib/analytics-service";

export const dynamic = "force-dynamic";

const BOT_PREVIEW_UA =
  /TelegramBot|TwitterBot|facebookexternalhit|WhatsApp|Slackbot|Discordbot|LinkedInBot|Googlebot|bingbot|Applebot/i;

export async function GET(
  req: NextRequest,
  { params }: { params: { code: string } | Promise<{ code: string }> }
) {
  const { code } = await Promise.resolve(params);
  if (!code || !/^[A-Za-z0-9_-]{4,32}$/.test(code)) {
    return new NextResponse("Link not found", { status: 404 });
  }

  const ua = req.headers.get("user-agent") || "";
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "unknown";

  const skipCount = BOT_PREVIEW_UA.test(ua);
  const result = await recordPostLinkClick(code, `${ip}|${ua}`, skipCount);

  if (!result.found) {
    return new NextResponse("Link not found", { status: 404 });
  }

  return NextResponse.redirect(result.targetUrl, {
    status: 302,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

export async function HEAD(
  req: NextRequest,
  { params }: { params: { code: string } | Promise<{ code: string }> }
) {
  const { code } = await Promise.resolve(params);
  if (!code || !/^[A-Za-z0-9_-]{4,32}$/.test(code)) {
    return new NextResponse(null, { status: 404 });
  }

  const result = await recordPostLinkClick(code, "head", true);
  if (!result.found) {
    return new NextResponse(null, { status: 404 });
  }

  return NextResponse.redirect(result.targetUrl, {
    status: 302,
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
