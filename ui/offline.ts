// Explicit, bounded, same-device timetable only. Never cache roster or
// attendance in persistent localStorage. Old unscoped timetable arrays
// are discarded rather than exposing another user's schedule.
export type TimetableRow = [string, number, string];
export function readOfflineTimetable(
  owner?: string,
  now = Date.now(),
): TimetableRow[] {
  try {
    const raw = JSON.parse(localStorage.getItem("edtSchedule") || "null");
    if (!raw) return [];
    if (
      raw.version !== 2 ||
      typeof raw.owner !== "string" ||
      !Number.isFinite(raw.expires) ||
      raw.expires <= now ||
      raw.expires > now + 86400000 ||
      (owner && owner !== raw.owner) ||
      !Array.isArray(raw.rows)
    ) {
      localStorage.removeItem("edtSchedule");
      return [];
    }
    return raw.rows
      .filter(
        (r: unknown): r is TimetableRow =>
          Array.isArray(r) &&
          r.length === 3 &&
          typeof r[0] === "string" &&
          Number.isFinite(r[1]) &&
          r[1] > now &&
          typeof r[2] === "string",
      )
      .slice(0, 500);
  } catch {
    try {
      localStorage.removeItem("edtSchedule");
    } catch {}
    return [];
  }
}
export function saveOfflineTimetable(owner: string, rows: TimetableRow[]) {
  localStorage.setItem(
    "edtSchedule",
    JSON.stringify({
      version: 2,
      owner,
      expires: Date.now() + 86400000,
      rows: rows.slice(0, 500),
    }),
  );
}
export function clearOfflineTimetable() {
  try {
    localStorage.removeItem("edtSchedule");
  } catch {}
}
