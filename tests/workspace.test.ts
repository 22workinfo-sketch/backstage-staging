import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "../src/lib/prisma";
import { COOKIE_NAME, createSessionToken, hashPassword } from "../src/lib/auth";
import {
  getWorkspaceDiagnostics,
  getWorkspaceSettings,
  updateWorkspaceSettings,
  validatePublicAppUrl,
  validateTimezone,
} from "../src/lib/workspace-service";
import { GET as workspaceGet, PATCH as workspacePatch } from "../src/app/api/workspace/settings/route";

describe("Workspace Settings & System Diagnostics", () => {
  let superAdminId: string;
  let viewerId: string;
  let superAdminEmail: string;
  let viewerEmail: string;

  beforeEach(async () => {
    const suffix = randomUUID().slice(0, 8);
    superAdminEmail = `ws_admin_${suffix}@test.local`;
    viewerEmail = `ws_viewer_${suffix}@test.local`;
    const pwHash = await hashPassword("TestPass123!");

    const [sa, vw] = await Promise.all([
      prisma.adminUser.create({
        data: {
          email: superAdminEmail,
          passwordHash: pwHash,
          role: "SUPER_ADMIN",
          isActive: true,
        },
      }),
      prisma.adminUser.create({
        data: {
          email: viewerEmail,
          passwordHash: pwHash,
          role: "VIEWER",
          isActive: true,
        },
      }),
    ]);

    superAdminId = sa.id;
    viewerId = vw.id;
  });

  afterEach(async () => {
    await prisma.auditLog.deleteMany({
      where: { adminUserId: { in: [superAdminId, viewerId] } },
    });
    await prisma.adminUser.deleteMany({
      where: { id: { in: [superAdminId, viewerId] } },
    });
    await prisma.workspaceSettings.deleteMany({ where: { id: "default" } });
  });

  it("validates public tracking URLs and IANA timezones strictly", () => {
    expect(validatePublicAppUrl("https://botdek.io/some/path")).toBe("https://botdek.io");
    expect(validatePublicAppUrl("")).toBeNull();
    expect(validatePublicAppUrl(null)).toBeNull();

    expect(() => validatePublicAppUrl("http://botdek.io")).toThrow("HTTPS");
    expect(() => validatePublicAppUrl("https://localhost:3000")).toThrow("localhost");
    expect(() => validatePublicAppUrl("not-a-url")).toThrow("valid URL");

    expect(validateTimezone("Asia/Yangon")).toBe("Asia/Yangon");
    expect(validateTimezone("UTC")).toBe("UTC");
    expect(() => validateTimezone("Invalid/Zone_123")).toThrow("Invalid IANA timezone");
  });

  it("persists workspace settings, records audit log, and returns live diagnostics", async () => {
    const initial = await getWorkspaceSettings();
    expect(initial.workspaceName).toBe("Botdesk Workspace");

    const updated = await updateWorkspaceSettings(
      {
        workspaceName: "Myan Service Hub",
        publicAppUrl: "https://botdek.io",
        defaultTimezone: "Asia/Bangkok",
        defaultTrackClicks: false,
        activityRetentionDays: 90,
      },
      superAdminId
    );

    expect(updated.workspaceName).toBe("Myan Service Hub");
    expect(updated.publicAppUrl).toBe("https://botdek.io");
    expect(updated.defaultTimezone).toBe("Asia/Bangkok");
    expect(updated.defaultTrackClicks).toBe(false);
    expect(updated.activityRetentionDays).toBe(90);

    const diagnostics = await getWorkspaceDiagnostics();
    expect(diagnostics.database.status).toBe("connected");
    expect(typeof diagnostics.database.latencyMs).toBe("number");
    expect(diagnostics.recentAuditLogs.some((l) => l.action === "WORKSPACE_SETTINGS_UPDATED")).toBe(
      true
    );
  });

  it("enforces authentication and role permissions on /api/workspace/settings", async () => {
    const unauthReq = new NextRequest("http://localhost:3000/api/workspace/settings");
    const unauthRes = await workspaceGet(unauthReq);
    expect(unauthRes.status).toBe(401);

    const viewerToken = await createSessionToken({
      id: viewerId,
      email: viewerEmail,
      role: "VIEWER",
      tokenVersion: 1,
    });
    const viewerGetReq = new NextRequest("http://localhost:3000/api/workspace/settings", {
      headers: { cookie: `${COOKIE_NAME}=${viewerToken}` },
    });
    const viewerGetRes = await workspaceGet(viewerGetReq);
    expect(viewerGetRes.status).toBe(200);
    const viewerGetData = await viewerGetRes.json();
    expect(viewerGetData.canEditWorkspace).toBe(false);

    const viewerPatchReq = new NextRequest("http://localhost:3000/api/workspace/settings", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        host: "localhost:3000",
        cookie: `${COOKIE_NAME}=${viewerToken}`,
      },
      body: JSON.stringify({ workspaceName: "Hacked Name" }),
    });
    const viewerPatchRes = await workspacePatch(viewerPatchReq);
    expect(viewerPatchRes.status).toBe(403);

    const adminToken = await createSessionToken({
      id: superAdminId,
      email: superAdminEmail,
      role: "SUPER_ADMIN",
      tokenVersion: 1,
    });
    const adminPatchReq = new NextRequest("http://localhost:3000/api/workspace/settings", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        host: "localhost:3000",
        cookie: `${COOKIE_NAME}=${adminToken}`,
      },
      body: JSON.stringify({
        workspaceName: "Botdesk Production",
        publicAppUrl: "https://botdek.io",
        defaultTimezone: "Asia/Yangon",
        defaultTrackClicks: true,
        activityRetentionDays: 365,
      }),
    });
    const adminPatchRes = await workspacePatch(adminPatchReq);
    expect(adminPatchRes.status).toBe(200);
    const adminPatchData = await adminPatchRes.json();
    expect(adminPatchData.settings.workspaceName).toBe("Botdesk Production");
    expect(adminPatchData.settings.activityRetentionDays).toBe(365);
  });
});
