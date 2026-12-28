import { Dashboard, Account, Filters, percent, rollup, date, t } from "./core";
import * as fflate from "fflate";
type Cell = string | number;
const e = (x: unknown) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function csvValue(v: unknown) {
  let t = String(v ?? "");
  if (/^[\s]*[=+\-@]/.test(t) || /^[\t\r\n]/.test(t)) t = "'" + t;
  return '"' + t.replace(/"/g, '""') + '"';
}
export function sheet(data: Dashboard, reportType: string): Cell[][] {
  const key = (
    {
      Module: "module_id",
      Department: "department",
      Lecturer: "lecturer",
      Semester: "term",
      Student: "student_id",
    } as Record<string, string>
  )[reportType];
  if (key)
    return [
      [reportType, "Attended", "Eligible", "Excused", "Attendance"],
      ...rollup(data.report, key).map((r) => {
        const x = data.report.find((v) => v[key] === r.name)!;
        return [
          key === "module_id"
            ? x.code + " · " + x.term
            : key === "student_id"
              ? x.student + " · " + (x.campus_id || x.student_id)
              : r.name,
          r.hits,
          r.total,
          r.excused,
          percent(r.hits, r.total),
        ];
      }),
    ];
  if (reportType === "Intervention outcomes")
    return [
      ["Module", "Term", "Open", "Resolved", "Overdue follow-ups"],
      ...(data.outcomes || []).map((x) => [
        x.code,
        x.term,
        x.ongoing,
        x.resolved,
        x.overdue,
      ]),
    ];
  if (reportType === "Interventions")
    return [
      ["Student", "Module", "Date", "State", "Note", "Next review"],
      ...data.notes.map((r) => [
        r.student,
        r.code,
        date(r.created_at),
        r.state,
        r.note,
        r.due || "",
      ]),
    ];
  if (reportType === "Absences")
    return [
      ["Student", "Module", "Class", "Decision", "Date"],
      ...(data.absenceReport || data.requests).map((r) => [
        r.student,
        r.code,
        r.label,
        r.status,
        date(r.created_at),
      ]),
    ];
  return [
    [
      "Student",
      "Module",
      "Term",
      "Activity",
      "Target",
      "Attended",
      "Eligible",
      "Attendance rate",
      "Needed",
      "University ID",
    ],
    ...data.report.map((r) => [
      r.student,
      r.code,
      r.term,
      r.kind,
      r.policy_target + "%",
      r.hits,
      r.total,
      percent(r.hits, r.total),
      r.needed ?? "Unreachable",
      r.campus_id || "",
    ]),
  ];
}
function workbook(rows: Cell[][]) {
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const link = (type: string, path: string) =>
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
    rel +
    "/" +
    type +
    '" Target="' +
    path +
    '"/></Relationships>';
  const files = {
    "[Content_Types].xml":
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    "_rels/.rels": link("officeDocument", "xl/workbook.xml"),
    "xl/workbook.xml":
      '<workbook xmlns="' +
      main +
      '" xmlns:r="' +
      rel +
      '"><sheets><sheet name="EdUTEND" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": link("worksheet", "worksheets/sheet1.xml"),
    "xl/worksheets/sheet1.xml":
      '<worksheet xmlns="' +
      main +
      '"><cols><col min="1" max="' +
      rows.reduce((max, row) => Math.max(max, row.length), 1) +
      '" width="26" customWidth="1"/></cols><sheetData>' +
      rows
        .map(
          (row) =>
            "<row>" +
            row
              .map((v) =>
                typeof v === "number"
                  ? "<c><v>" + v + "</v></c>"
                  : '<c t="inlineStr"><is><t>' +
                    e(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "") +
                    "</t></is></c>",
              )
              .join("") +
            "</row>",
        )
        .join("") +
      "</sheetData></worksheet>",
  };
  return fflate.zipSync(
    Object.fromEntries(
      Object.entries(files).map(([k, v]) => [k, fflate.strToU8(v)]),
    ),
  );
}
export async function exportReport(
  type: string,
  reportType: string,
  records: Cell[][],
  me: Account,
  filters: Filters,
  scope: string,
  context: string[] = [],
) {
  const rows = [
    [
      me.institution,
      filters.term || t("All terms"),
      t(reportType),
      date(Date.now()),
      t(scope),
      records.length - 1,
      ...context,
    ],
    ...records,
  ];
  if (type === "pdf") {
    const table = document.createElement("table");
    table.className = "printReport";
    const caption = table.createCaption();
    caption.textContent = rows[0].filter((x) => x !== "").join(" · ");
    const headers = table.createTHead().insertRow();
    for (const value of rows[1] || []) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = String(value);
      headers.append(th);
    }
    const body = table.createTBody();
    for (const row of rows.slice(2)) {
      const tr = body.insertRow();
      for (const value of row) tr.insertCell().textContent = String(value);
    }
    document.body.append(table);
    document.body.classList.add("printingReport");
    try {
      window.print();
    } finally {
      table.remove();
      document.body.classList.remove("printingReport");
    }
    return;
  }
  const blob = new Blob([
    type === "csv"
      ? "\uFEFF" + rows.map((row) => row.map(csvValue).join(",")).join("\r\n")
      : new Uint8Array(
          workbook(
            rows.map((row, i) =>
              row.map((x, k) =>
                i > 1 &&
                ["Attended", "Eligible", "Excused", "Needed"]
                  .map(t)
                  .includes(String(records[0][k])) &&
                /^\d+$/.test(String(x))
                  ? Number(x)
                  : x,
              ),
            ),
          ),
        ),
  ]);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "EdUTEND-" + t(reportType) + "." + type;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function calendar(data: Dashboard) {
  const stamp = (t: string | number) =>
    new Date(t).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const safe = (v: string) =>
    String(v)
      .replace(/\\/g, "\\\\")
      .replace(/[\r\n]+/g, " ")
      .replace(/([;,])/g, "\\$1");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//EdUTEND//Timetable//EN",
  ];
  for (const t of data.schedule)
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + safe(t.id) + "@edutend",
      "DTSTAMP:" + stamp(Date.now()),
      "DTSTART:" + stamp(t.starts_at),
      "SUMMARY:" + safe(t.code + " " + t.label),
      "LOCATION:" + safe(t.room),
      "END:VEVENT",
    );
  lines.push("END:VCALENDAR", "");
  const a = document.createElement("a");
  a.download = "EdUTEND.ics";
  a.href = URL.createObjectURL(
    new Blob([lines.join("\r\n")], { type: "text/calendar" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
