import "server-only";
import { readFile } from "node:fs/promises";
import { CompensationError, payrollDocuments, type PayslipData } from "@/server/services/payroll";
import { money, statementLines } from "./statement";

type Report = Awaited<ReturnType<typeof payrollDocuments>>;
function summary(slips: PayslipData[]) {
  const totals = {
    gross: BigInt(0),
    recovered: BigInt(0),
    net: BigInt(0),
    paid: BigInt(0),
    outstanding: BigInt(0),
  };
  for (const s of slips)
    for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] += s[k];
  return totals;
}

function monthlyLines(slips: PayslipData[]) {
  const total = summary(slips);
  const lines = [
    { label: "Approved paydays", value: String(slips.length), strong: true },
    { label: "Gross earnings", value: money(total.gross), strong: false },
    { label: "Recovered", value: money(total.recovered), strong: false },
    { label: "Net earnings", value: money(total.net), strong: true },
    { label: "Paid", value: money(total.paid), strong: false },
    { label: "Outstanding", value: money(total.outstanding), strong: true },
  ];
  for (const s of slips) {
    lines.push(
      { label: s.name + " · " + s.staffId, value: s.payday, strong: true },
      { label: "Net " + money(s.net) + " · Paid " + money(s.paid), value: s.status, strong: false },
      { label: "Outstanding", value: money(s.outstanding), strong: false },
    );
  }
  return lines;
}

async function pdf(title: string, lines: ReturnType<typeof statementLines>) {
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor("EddGima");
  const [font, bold, logo] = await Promise.all([
    doc.embedFont(StandardFonts.Helvetica),
    doc.embedFont(StandardFonts.HelveticaBold),
    readFile(process.cwd() + "/public/images/logo.png").then((bytes) => doc.embedPng(bytes)),
  ]);
  const supported = new Set(font.getCharacterSet());
  let substituted = false;
  function printable(text: string) {
    if (Array.from(text).some((c) => !supported.has(c.codePointAt(0)!) && !/\s/.test(c)))
      substituted = true;
    return Array.from(text.replace(/\s+/g, " "), (c) =>
      supported.has(c.codePointAt(0)!)
        ? c
        : c
            .normalize("NFD")
            .replace(/\p{M}/gu, "")
            .replace(/[^ -~]/g, "?"),
    ).join("");
  }
  function newPage() {
    const page = doc.addPage([595, 842]);
    page.drawImage(logo, { x: 42, y: 757, ...logo.scaleToFit(49, 49) });
    page.drawText("EddGima", { font: bold, size: 12, x: 100, y: 791 });
    page.drawText(title, { font: bold, size: 17, x: 100, y: 766 });
    page.drawLine({ start: { x: 42, y: 745 }, end: { x: 553, y: 745 }, thickness: 1 });
    page.drawText("Private payroll document    /    Page " + doc.getPageCount(), {
      font,
      size: 9,
      x: 42,
      y: 29,
    });
    return page;
  }
  let page = newPage(),
    y = 720;
  for (const line of lines) {
    const face = line.strong ? bold : font;
    const size = line.strong ? 11 : 10;
    const value = printable(line.value);
    const right = 553 - face.widthOfTextAtSize(value, size);
    const width = right - 58;
    let text = printable(line.label);
    let first = true;
    do {
      if (y < 55) {
        page = newPage();
        y = 720;
      }
      let length = Math.min(text.length, 280);
      while (length > 1 && face.widthOfTextAtSize(text.slice(0, length), size) > width) length--;
      if (length < text.length && text.lastIndexOf(" ", length) > 0)
        length = text.lastIndexOf(" ", length);
      page.drawText(text.slice(0, length), { font: face, size, x: 42, y });
      if (first && value) page.drawText(value, { font: face, size, x: right, y });
      first = false;
      text = text.slice(length).trimStart();
      y -= text ? 15 : line.strong ? 25 : 20;
    } while (text);
  }
  if (substituted)
    for (const sheet of doc.getPages())
      sheet.drawText("Some characters were substituted. Check the original spelling in the app.", {
        font,
        size: 8,
        x: 42,
        y: 16,
      });
  return doc.save();
}

async function workbook(report: Report) {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  book.creator = "EddGima";
  function sheet(name: string, headers: string[]) {
    const ws = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = headers.map((header, i) => ({ header, width: i === 1 ? 32 : 21 }));
    ws.getRow(1).font = { bold: true };
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
    return (values: (string | bigint)[], total = false) => {
      // Explicit string cells preserve references beginning with =, +, - or @ as data.
      const row = ws.addRow(
        values.map((v) => {
          if (typeof v !== "bigint") return v;
          // Excel only preserves 15 significant digits. Keep larger values exact as text.
          if (String(v < 0 ? -v : v).length > 15) return money(v);
          return Number(v) / 100;
        }),
      );
      values.forEach((v, i) => {
        if (typeof v === "bigint") row.getCell(i + 1).numFmt = '"GHS" #,##0.00';
      });
      if (total) row.font = { bold: true };
    };
  }
  const who = ["Staff ID", "Name"];
  const pay = [...who, "Payday"];
  const earnings = sheet("Earnings", [
    ...pay,
    "Salary",
    "Commission",
    "Bonus",
    "Adjustment",
    "Gross",
    "Recovered",
    "Net",
    "Paid",
    "Outstanding",
    "Leave pay",
  ]);
  const commissions = sheet("Commissions", [
    ...pay,
    "Sale date",
    "Sale",
    "Terms",
    "Revenue",
    "Commission",
  ]);
  const payments = sheet("Payments", [
    ...who,
    "Payment date",
    "Method",
    "Reference",
    "Status",
    "Recorded",
    "Active amount",
  ]);
  const outstanding = sheet("Outstanding", [...pay, "Status", "Net", "Paid", "Outstanding"]);
  let salary = BigInt(0),
    commission = BigInt(0),
    bonus = BigInt(0),
    leavePay = BigInt(0),
    adjustments = BigInt(0),
    revenue = BigInt(0),
    salesCommission = BigInt(0),
    active = BigInt(0);
  for (const s of report.slips) {
    const worker = [s.staffId, s.name, s.payday];
    const component = (name: string) =>
      s.statement.earnings.reduce(
        (sum, e) => sum + (e.component === name ? BigInt(e.gross) : BigInt(0)),
        BigInt(0),
      );
    const a = component("Salary"),
      b = component("Commission"),
      c = component("Bonus");
    const change = (s.statement.adjustments ?? []).reduce(
      (sum, e) => sum + BigInt(e.amount),
      BigInt(0),
    );
    salary += a;
    commission += b;
    bonus += c;
    const leave = component("Leave pay");
    leavePay += leave;
    adjustments += change;
    earnings([
      ...worker,
      a,
      b,
      c,
      change,
      s.gross,
      s.recovered,
      s.net,
      s.paid,
      s.outstanding,
      leave,
    ]);
    for (const sale of s.commissions) {
      commissions([...worker, sale.date, sale.label, sale.terms, sale.total, sale.amount]);
      revenue += sale.total;
      salesCommission += sale.amount;
    }
    if (s.outstanding) outstanding([...worker, s.status, s.net, s.paid, s.outstanding]);
  }
  for (const p of report.payments) {
    const amount = p.reversed ? BigInt(0) : p.amount;
    payments([p.staffId, p.name, p.date, p.method, p.reference, p.status, p.amount, amount]);
    active += amount;
  }
  const t = summary(report.slips);
  earnings(
    [
      "Total",
      "",
      "",
      salary,
      commission,
      bonus,
      adjustments,
      t.gross,
      t.recovered,
      t.net,
      t.paid,
      t.outstanding,
      leavePay,
    ],
    true,
  );
  commissions(["Total", "", "", "", "", "", revenue, salesCommission], true);
  payments(["Total", "", "", "", "", "", "", active], true);
  outstanding(["Total", "", "", "", "", "", t.outstanding], true);
  return new Uint8Array(await book.xlsx.writeBuffer());
}

export async function exportPayroll(params: URLSearchParams) {
  const slip = params.get("slip"),
    month = params.get("month"),
    type = params.get("type");
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const unavailable = () => new Response("Document unavailable.", { status: 404, headers });
  if (type !== "pdf" && type !== "xlsx") return unavailable();
  if (slip !== null && (type !== "pdf" || month !== null)) return unavailable();
  if (!slip && !month) return unavailable();
  try {
    const data = await payrollDocuments(slip !== null ? { slip } : { month: month! });
    const name = slip
      ? "payslip-" + data.slips[0].payday + "-r" + data.slips[0].revision
      : "payroll-" + month;
    const bytes =
      type === "xlsx"
        ? await workbook(data)
        : slip
          ? await pdf("Payslip · " + data.slips[0].payday, statementLines(data.slips[0]))
          : await pdf("Payroll summary · " + month, monthlyLines(data.slips));
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...headers,
        "Content-Type":
          type === "pdf"
            ? "application/pdf"
            : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="' + name + "." + type + '"',
      },
    });
  } catch (error) {
    if (error instanceof CompensationError) return unavailable();
    throw error;
  }
}
