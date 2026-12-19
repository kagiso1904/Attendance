function sheet() {
  const key = {
    Module: "module_id",
    Department: "department",
    Lecturer: "lecturer",
    Semester: "term",
    Student: "student_id",
  }[reportType];
  if (key)
    return [
      [reportType, "Attended", "Eligible", "Excused", "Attendance"],
      ...rollup(data.report, key).map((r) => {
        const x = data.report.find((v) => v[key] === r.name);
        return [
          key === "module_id"
            ? x.code + " · " + x.term
            : key === "student_id"
              ? x.student + " · " + x.student_id
              : r.name,
          r.hits,
          r.total,
          r.excused,
          percent(r.hits, r.total),
        ];
      }),
    ];
  if (reportType === "Interventions")
    return [
      ["Student", "Module", "Date", "State", "Note"],
      ...data.notes.map((r) => [
        r.student,
        r.code,
        date(r.created_at),
        r.state,
        r.note,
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
      "Rate",
      "Needed",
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
    ]),
  ];
}
function reports() {
  const [head, ...body] = sheet();
  return panel(
    me.institution + " · " + (filters.term || "All terms"),
    '<div class="actions"><label>Report<select id="reportType">' +
      choices(
        [
          "Module",
          "Individual",
          "Semester",
          "Absences",
          ...(me.role === "student"
            ? []
            : ["Student", "Department", "Lecturer", "Interventions"]),
        ],
        reportType,
      ) +
      "</select></label>" +
      button("export", "csv", "CSV") +
      button("export", "xlsx", "Excel") +
      button("export", "pdf", "Print / PDF") +
      "</div><p>" +
      e(reportType) +
      " · " +
      body.length +
      " rows" +
      "</p>" +
      table(
        head,
        body.map((row) => "<tr>" + row.map(cell).join("") + "</tr>"),
      ),
    true,
  );
}
function workbook(rows) {
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const link = (type, path) =>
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
      '"><cols><col min="1" max="9" width="26" customWidth="1"/></cols><sheetData>' +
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
async function exportReport(type) {
  if (type === "xlsx") await vendor("zip");
  if (type === "pdf") return window.print();
  const rows = [
    [
      me.institution,
      filters.term || window.edtText("All terms"),
      window.edtText(reportType),
    ],
    ...sheet().map((row, i) => (i ? row : row.map(window.edtText))),
  ];
  const blob = new Blob([
    type === "csv"
      ? "\uFEFF" + rows.map((row) => row.map(csvValue).join(",")).join("\r\n")
      : workbook(rows),
  ]);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "EdUTEND-" + reportType + "." + type;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
