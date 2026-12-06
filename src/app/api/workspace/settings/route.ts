import { NextRequest, NextResponse } from "next/server";
import { getAdminSession, enforcePasswordChangeStatus } from "@/lib/auth";
import { verifyRequestOrigin } from "@/lib/rate-limit";
import {
  getWorkspaceSettings,
  updateWorkspaceSettings,
  getWorkspaceDiagnostics,
} from "@/lib/workspace-service";

export const dynamic = "force-dynamic";

function isWorkspaceAdmin(role: string) {
  return role === "SUPER_ADMIN" || role === "ADMIN";
}

export async function GET(req: NextRequest) {
  try {
    const session = await getAdminSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const pwdCheck = enforcePasswordChangeStatus(session);
    if (pwdCheck) return pwdCheck;

    const [settings, diagnostics] = await Promise.all([
      getWorkspaceSettings(),
      getWorkspaceDiagnostics(),
    ]);

    return NextResponse.json({
      success: true,
      settings,
      diagnostics,
      canEditWorkspace: isWorkspaceAdmin(session.role),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load workspace settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const originCheck = verifyRequestOrigin(req);
    if (!originCheck.isValid) {
      return NextResponse.json(
        { error: originCheck.error || "Forbidden" },
        { status: 403 }
      );
    }

    const session = await getAdminSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const pwdCheck = enforcePasswordChangeStatus(session);
    if (pwdCheck) return pwdCheck;

    if (!isWorkspaceAdmin(session.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only ADMIN or SUPER_ADMIN can update workspace settings." },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    const updated = await updateWorkspaceSettings(
      {
        workspaceName: body.workspaceName,
        publicAppUrl: body.publicAppUrl,
        defaultTimezone: body.defaultTimezone,
        defaultTrackClicks: body.defaultTrackClicks,
        activityRetentionDays: body.activityRetentionDays,
      },
      session.id
    );

    return NextResponse.json({
      success: true,
      settings: updated,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update workspace settings";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
