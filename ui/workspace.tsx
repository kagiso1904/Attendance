import React, { useState, useRef, useEffect } from "react";

import {
  Bell,
  Menu,
  X,
  ArrowUpRight,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  MapPin,
  QrCode,
  Settings2,
  Search,
  BookOpen,
  GraduationCap,
  ArrowRight,
  Check,
  PanelLeft,
  UserRound,
  Download,
  SlidersHorizontal,
  CircleCheck,
} from "lucide-react";
import {
  useReactTable,
  getSortedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getCoreRowModel,
} from "@tanstack/react-table";

import { t, calendarText, Model, noticeText, useSession, Button } from "./core";
function Sheet({ m }: { m: Model }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState("Inbox");
  const unread =
    m.data.inbox[0]?.unread ?? m.data.inbox.filter((n) => !n.seen).length;
  const open = (s: string) => {
    setView(s);
    dialog.current?.showModal();
  };
  const go = (s: string) => {
    dialog.current?.close();
    m.go(s);
  };
  const initials = m.me.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join("");
  return (
    <>
      <button
        className="iconButton bell"
        aria-label={t("Notifications") + " " + unread}
        onClick={() => open("Inbox")}
      >
        <Bell size={20} />
        {unread > 0 && <b>{unread}</b>}
      </button>
      <button
        className="avatar"
        aria-label={initials + " · " + m.me.name}
        onClick={() => open("Settings")}
      >
        <span translate="no">{initials}</span>
      </button>
      <button
        className="iconButton mobileOpen"
        aria-label={t("Workspace")}
        onClick={() => open("Workspace")}
      >
        <Menu />
      </button>
      <dialog
        className="sheet"
        ref={dialog}
        aria-label={t(view)}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div className="sheetInner">
          <div className="sheetHead">
            <h2>{t(view)}</h2>
            <button
              className="iconButton"
              aria-label={t("Close")}
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          {view === "Inbox" ? (
            <>
              {m.data.inbox.slice(0, 12).map((n) => (
                <button
                  key={n.id}
                  className="noteRow"
                  onClick={() => {
                    go("Inbox");
                    requestAnimationFrame(() => {
                      const item = Array.from(
                        document.querySelectorAll<HTMLElement>(".letter"),
                      ).find((el) => el.dataset.notice === n.id);
                      if (item) {
                        item.tabIndex = -1;
                        item.focus();
                        item.scrollIntoView({ block: "center" });
                      }
                    });
                  }}
                >
                  <small>
                    {n.seen ? t("Read") : t("Unread")} · {m.date(n.created_at)}
                  </small>
                  <span translate="no">{noticeText(n.body)}</span>
                </button>
              ))}
              {!m.data.inbox.length && <p>{t("You are up to date.")}</p>}
              <button className="go" onClick={() => go("Inbox")}>
                {t("Inbox")} <ArrowRight size={17} />
              </button>
            </>
          ) : (
            <>
              <div className="profile" translate="no">
                <strong>{m.me.name}</strong>
                <p>{m.me.institution}</p>
              </div>
              {(view === "Settings" ? ["Privacy", "Settings"] : m.tabs).map(
                (s) => (
                  <button className="menuRow" key={s} onClick={() => go(s)}>
                    {t(s)}
                    <ChevronRight size={16} />
                  </button>
                ),
              )}
              <button
                className="go"
                onClick={() => {
                  dialog.current?.close();
                  m.logout();
                }}
              >
                {t("Sign out")}
              </button>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
function Overview({ m }: { m: Model }) {
  const { execute } = useSession();
  const student = m.me.role === "student",
    admin = m.me.role === "admin";
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  const next = m.data.schedule
    .filter((s) => Date.parse(s.starts_at) > now - (student ? 0 : 15 * 60000))
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0];
  const live = m.data.sessions.find(
    (s) =>
      !s.closed_at &&
      !s.cancelled &&
      Date.parse(s.ends_at) > now &&
      (!student || !s.receipt),
  );
  const day = calendarText(Date.now(), "day");
  const main = admin ? "Insights" : "Attendance";
  const target = admin
    ? "Insights"
    : student
      ? "Check in"
      : "Manage attendance";
  const [compact, setCompact] = useState(
    localStorage.getItem("edtCompact:" + m.me.id) === "1",
  );
  return (
    <>
      <section className="welcome">
        <div className="leadBlock">
          <small>
            <CalendarDays size={15} />
            {day}
          </small>
          <h2 translate="no">
            {t("Welcome")}, {m.me.name.trim()}
          </h2>
          <p>
            {t(
              admin
                ? "Institution administration"
                : student
                  ? "Student portal"
                  : "Teaching workspace",
            )}{" "}
            · <span translate="no">{m.me.institution}</span>
          </p>
          <div className="heroButtons">
            <button onClick={() => m.go(main)}>
              {student ? <QrCode size={18} /> : <ArrowUpRight size={18} />}
              {t(target)}
            </button>
            <button
              onClick={() => m.go(admin ? "Student services" : "Timetable")}
            >
              {t(admin ? "Student services" : "Timetable")}
            </button>
          </div>
        </div>
        <div className="nextSlot">
          {live && !admin ? (
            <>
              <small>{t("Active classes")}</small>
              <strong translate="no">
                {live.code} · {live.label}
              </strong>
              <span>{m.date(live.starts_at)}</span>
              <button
                onClick={() =>
                  student ? m.go("Attendance") : m.open("qr", live)
                }
              >
                {t(student ? "Check in" : "Display code")}{" "}
                <ArrowRight size={16} />
              </button>
            </>
          ) : admin ? (
            <>
              <small>{t("Awaiting review")}</small>
              <strong>
                {t("Absence requests")} · {m.metrics[2][1]}
              </strong>
              <button onClick={() => m.go("Requests")}>
                {t("Review absence requests")} <ArrowRight size={16} />
              </button>
            </>
          ) : (
            <>
              <small>{t("Your next class")}</small>
              {next ? (
                <>
                  <strong translate="no">
                    {next.code} · {next.label}
                  </strong>
                  <span>{m.date(next.starts_at)}</span>
                  <span translate="no">
                    <MapPin size={14} />
                    {next.room}
                  </span>
                  {!student && (
                    <>
                      {Math.abs(Date.parse(next.starts_at) - now) <=
                        15 * 60000 && (
                        <Button
                          label="Open now · 50 min"
                          click={() =>
                            execute("session.create", {
                              slot: next.id,
                              module: next.module_id,
                              label: next.label,
                              kind: next.kind || "Lecture",
                              minutes: 50,
                              late: 10,
                            })
                          }
                        />
                      )}
                      <button onClick={() => m.open("start", next)}>
                        {t("Start class")} <ArrowRight size={15} />
                      </button>
                    </>
                  )}
                </>
              ) : (
                <p>
                  {t(
                    "No upcoming classes are scheduled for the selected period.",
                  )}
                </p>
              )}
            </>
          )}
        </div>
      </section>
      <div className="headingStrip">
        <h2>{t("Participation")}</h2>
        <button
          className="viewToggle"
          aria-pressed={compact}
          onClick={() => {
            localStorage.setItem("edtCompact:" + m.me.id, compact ? "0" : "1");
            setCompact(!compact);
          }}
        >
          <SlidersHorizontal size={16} />
          {t("Compact view")}
        </button>
      </div>
      <div className={"numbers" + (compact ? " compact" : "")}>
        {m.metrics.map(([label, value, hint, dest]) => (
          <button key={label} onClick={() => m.go(dest)}>
            <span>
              {t(label)}
              <ArrowUpRight size={16} />
            </span>
            <strong>{value}</strong>
            {!compact && <small>{t(hint)}</small>}
          </button>
        ))}
      </div>
    </>
  );
}
function Trend({ m }: { m: Model }) {
  const [period, setPeriod] = useState(6);
  const [active, setActive] = useState(-1);
  const rows = m.data.trends.slice(-period);
  const points = rows.map((row, i) => ({
    x: rows.length === 1 ? 240 : 24 + (432 * i) / (rows.length - 1),
    y: 151 - 1.32 * (row.total ? (100 * row.hits) / row.total : 0),
    pct: row.total ? Math.round((100 * row.hits) / row.total) + "%" : "—",
    label: calendarText(row.month + "-01T12:00:00Z", "month"),
  }));
  const path = points
    .map((p, i) => (i ? "L" : "M") + p.x + " " + p.y)
    .join(" ");
  const idx = active < 0 || active >= rows.length ? rows.length - 1 : active;
  return (
    <>
      <div className="sheetHead">
        <h2>{t("Monthly attendance")}</h2>
        <div className="periods">
          <span>{t("Months")}</span>
          {[3, 6, 12].map((n) => (
            <button
              key={n}
              aria-pressed={period === n}
              aria-label={t("Last # months").replace("#", String(n))}
              title={t("Last # months").replace("#", String(n))}
              onClick={() => {
                setPeriod(n);
                setActive(-1);
              }}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      {rows.length ? (
        <>
          <p className="trendVal" aria-live="polite">
            <strong>{points[idx].pct}</strong> {points[idx].label} ·{" "}
            {rows[idx].hits}/{rows[idx].total}
          </p>
          <details className="trendTable">
            <summary>{t("Attendance records")}</summary>
            <table>
              <thead>
                <tr>
                  <th>{t("Months")}</th>
                  <th>{t("Attended")}</th>
                  <th>{t("Attendance rate")}</th>
                </tr>
              </thead>
              <tbody>
                {points.map((p, i) => (
                  <tr key={i}>
                    <td>{p.label}</td>
                    <td>
                      {rows[i].hits}/{rows[i].total}
                    </td>
                    <td>{p.pct}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
          <svg
            className="trend"
            viewBox="0 0 480 183"
            aria-label={t("Monthly attendance")}
            role="group"
            onMouseLeave={() => setActive(-1)}
          >
            <defs>
              <linearGradient id="wash" x2="0" y2="1">
                <stop stopColor="currentColor" stopOpacity=".24" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[19, 52, 85, 118, 151].map((y) => (
              <path key={y} d={"M12 " + y + "H468"} stroke="var(--edge)" />
            ))}
            <path
              d={
                path +
                "L" +
                points[points.length - 1].x +
                " 151H" +
                points[0].x +
                "Z"
              }
              fill="url(#wash)"
            />
            <path
              d={path}
              stroke="currentColor"
              strokeWidth="3"
              fill="none"
              strokeLinejoin="round"
            />
            {points.map((p, i) => (
              <g
                key={i}
                tabIndex={0}
                role="button"
                aria-label={p.label + " " + p.pct}
                onFocus={() => setActive(i)}
                onClick={() => setActive(i)}
                onMouseEnter={() => setActive(i)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setActive(i);
                }}
              >
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={i === idx ? 7 : 4}
                  fill="var(--paper)"
                  strokeWidth="3"
                  stroke="currentColor"
                />
                <circle cx={p.x} cy={p.y} r="18" fill="transparent" />
                {(points.length <= 6 || i % 2 === 0) && (
                  <text
                    x={p.x}
                    y="176"
                    textAnchor="middle"
                    fill="var(--muted)"
                    fontSize="13"
                  >
                    {p.label}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </>
      ) : (
        <p>{t("No records for this selection.")}</p>
      )}
    </>
  );
}
function DataView({
  head,
  rows,
  storage,
  actions,
}: {
  actions?: (rows: string[][], scope: string) => React.ReactNode;
  head: string[];
  rows: string[][];
  storage: string;
}) {
  const [filter, set] = useState("");
  const [selection, setSelection] = useState<Record<string, boolean>>({});
  const [chosen, only] = useState(false);
  const [visible, show] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(storage) || "{}") || {};
    } catch {
      return {};
    }
  });
  const columns = React.useMemo(
    () =>
      head.map((header, i) => ({
        id: "c" + i,
        header,
        accessorFn: (r: string[]) => r[i] ?? "",
      })),
    [head],
  );
  const model = useReactTable({
    data: rows,
    columns,
    state: {
      globalFilter: filter,
      rowSelection: selection,
      columnVisibility: visible,
    },
    onRowSelectionChange: setSelection,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageIndex: 0, pageSize: 15 } },
    autoResetPageIndex: false,
  });
  const selected = model.getFilteredSelectedRowModel().rows;
  const count = selected.length;
  const indexes = model
    .getVisibleLeafColumns()
    .map((c) => Number(c.id.slice(1)));
  const output =
    count || chosen
      ? model.getSortedRowModel().rows.filter((r) => r.getIsSelected())
      : model.getSortedRowModel().rows;
  const scope = count || chosen ? "Selected" : filter ? "Filtered rows" : "All";
  const list = chosen
    ? model.getFilteredSelectedRowModel().rows
    : model.getRowModel().rows;
  return (
    <>
      {actions?.(
        [
          indexes.map((i) => t(head[i])),
          ...output.map((r) => indexes.map((i) => r.original[i])),
        ],
        scope,
      )}
      <div className="tableTools">
        <input
          type="search"
          aria-label={t("Filter rows")}
          placeholder={t("Filter rows")}
          value={filter}
          onChange={(e) => {
            set(e.target.value);
            model.setPageIndex(0);
          }}
        />
        <details>
          <summary>{t("Columns")}</summary>
          <div>
            {head.map((h, i) => (
              <label key={i}>
                <input
                  type="checkbox"
                  disabled={!i}
                  checked={visible["c" + i] !== false}
                  onChange={(e) => {
                    const v = { ...visible, ["c" + i]: e.target.checked };
                    show(v);
                    localStorage.setItem(storage, JSON.stringify(v));
                  }}
                />
                {t(h)}
              </label>
            ))}
          </div>
        </details>
        {(count > 0 || chosen) && (
          <button className="secondary" onClick={() => only(!chosen)}>
            {chosen ? t("All") : t("Selected")} ({count})
          </button>
        )}
      </div>
      <div className="scroll" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th className="checkCell">
                <input
                  aria-label={t("Select all rows on this page")}
                  type="checkbox"
                  checked={model.getIsAllPageRowsSelected()}
                  onChange={model.getToggleAllPageRowsSelectedHandler()}
                />
              </th>
              {model.getHeaderGroups()[0].headers.map((h) => (
                <th
                  key={h.id}
                  aria-sort={
                    h.column.getIsSorted() === "asc"
                      ? "ascending"
                      : h.column.getIsSorted() === "desc"
                        ? "descending"
                        : "none"
                  }
                >
                  <button onClick={h.column.getToggleSortingHandler()}>
                    {t(head[Number(h.column.id.slice(1))])}
                    <ArrowUpDown size={13} />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id}>
                <td className="checkCell">
                  <input
                    type="checkbox"
                    aria-label={r.original[0]}
                    checked={r.getIsSelected()}
                    onChange={r.getToggleSelectedHandler()}
                  />
                </td>
                {r.getVisibleCells().map((c) => (
                  <td key={c.id} translate="no">
                    {String(c.getValue())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && <p>{t("No records for this selection.")}</p>}
      {!chosen && model.getPageCount() > 1 && (
        <div className="pages actions">
          <button
            className="secondary"
            disabled={!model.getCanPreviousPage()}
            onClick={() => model.previousPage()}
          >
            {t("Previous")}
          </button>
          {model.getState().pagination.pageIndex + 1} / {model.getPageCount()}
          <button
            className="secondary"
            disabled={!model.getCanNextPage()}
            onClick={() => model.nextPage()}
          >
            {t("Next")}
          </button>
        </div>
      )}
    </>
  );
}

export { Sheet, Overview, Trend, DataView };
