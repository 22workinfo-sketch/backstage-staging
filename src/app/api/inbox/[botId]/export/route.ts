import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { inboxRequest } from "@/lib/inbox/http";
import { exportInboxThreadsForExcel } from "@/lib/inbox/threads";

type Context = { params: { botId: string } };
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: Context) {
  return inboxRequest(req, async (user) => {
    const { botName, rows } = await exportInboxThreadsForExcel(
      user,
      params.botId,
      req.nextUrl.searchParams
    );

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Botdesk Support Inbox";
    workbook.created = new Date();

    const sheet = workbook.addWorksheet("Telegram Usernames", {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    sheet.columns = [
      { header: "No.", key: "no", width: 8 },
      { header: "Display Name", key: "name", width: 26 },
      { header: "Telegram Username", key: "username", width: 24 },
      { header: "Telegram Chat ID", key: "chatId", width: 20 },
      { header: "Status", key: "status", width: 12 },
      { header: "Assigned Staff", key: "ownerEmail", width: 26 },
      { header: "Last Message", key: "preview", width: 42 },
      { header: "Last Activity (UTC)", key: "lastActivityAt", width: 24 },
    ];

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
    headerRow.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F172A" },
    };
    headerRow.alignment = { vertical: "middle" };
    headerRow.height = 24;

    rows.forEach((row, index) => {
      sheet.addRow({
        no: index + 1,
        ...row,
      });
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const safeBotSlug = botName
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "inbox";
    const dateSlug = new Date().toISOString().slice(0, 10);
    const filename = `${safeBotSlug}-usernames-${dateSlug}.xlsx`;

    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
