import React, { useContext, createContext, useState } from "react";
import i18next from "i18next";
import { phrases } from "./strings";
const languages = {
  en: "English",
  zu: "isiZulu",
  xh: "isiXhosa",
  st: "Sesotho",
  af: "Afrikaans",
};
const translations = phrases.split("\n").map((line) => line.split("|"));
const resources = Object.fromEntries(
  Object.keys(languages).map((code, i) => [
    code,
    {
      translation: Object.fromEntries(
        translations.map((r) => [r[0].toLowerCase(), r[i]]),
      ),
    },
  ]),
);
let selectedLanguage = Object.hasOwn(languages, localStorage.edtLang)
  ? String(localStorage.edtLang)
  : "en";
export const lang = () => selectedLanguage;
export const locale = () => lang() + "-ZA";
void i18next.init({
  lng: lang(),
  resources,
  initAsync: false,
  nsSeparator: false,
  keySeparator: false,
  interpolation: { escapeValue: false },
  fallbackLng: "en",
});
export function t(s: string): string {
  if (!s) return s;
  if (lang() === "en") {
    if (s === "admin") return "Administrator";
    if (
      [
        "student",
        "lecturer",
        "pending",
        "absent",
        "present",
        "late",
        "approved",
        "rejected",
        "excused",
        "open",
        "closed",
        "cancelled",
        "resolved",
      ].includes(s)
    )
      return s[0].toUpperCase() + s.slice(1);
    return s;
  }
  const key = s === "admin" ? "administrator" : s.toLowerCase();
  if (i18next.exists(key, { lng: lang() }))
    return String(i18next.t(key, { lng: lang() }));
  if (s.includes(" · ")) return s.split(" · ").map(t).join(" · ");
  return s;
}
export const LocaleContext = createContext<(s: string) => void>(() => {});
export function Language() {
  const set = useContext(LocaleContext);
  return (
    <select
      id="locale"
      aria-label={t("Language")}
      value={lang()}
      onChange={(e) => {
        selectedLanguage = e.target.value;
        localStorage.edtLang = selectedLanguage;
        set(e.target.value);
      }}
    >
      {Object.entries(languages).map(([id, title]) => (
        <option key={id} value={id}>
          {title}
        </option>
      ))}
    </select>
  );
}
export type Account = {
  id: string;
  name: string;
  role: "student" | "lecturer" | "admin";
  institution: string;
  must_change?: boolean;
  session_expiry?: string;
};
export type Row = Record<string, any>;
export interface Dashboard {
  parallelSessions?: boolean;
  modules: Row[];
  users: Row[];
  terms: Row[];
  sessions: Row[];
  requests: Row[];
  logs: Row[];
  schedule: Row[];
  notes: Row[];
  trends: Row[];
  brand: Row;
  workload: Row[];
  summary?: Row[];
  report: Row[];
  absenceReport?: Row[];
  duties: Row[];
  tutorModules?: Row[];
  tutorSessions?: Row[];
  inbox: Row[];
  rules: Row[];
  cases: Row[];
  overlaps?: Row[];
  outcomes?: Row[];
  placements?: Row[];
  policies: Row[];
  retention?: Row;
  executive: Row[];
  connections?: string[];
  activity: Row;
  devices: number;
  pending: number;
  target: number;
}
export type Filters = {
  term?: string;
  search?: string;
  users?: number;
  sessions?: number;
  logs?: number;
  requests?: number;
  cases?: number;
  overlaps?: number;
  inbox?: number;
  policies?: number;
};
export type Model = {
  me: Account;
  data: Dashboard;
  tab: string;
  tabs: string[];
  metrics: string[][];
  date: typeof date;
  go: (s: string) => void;
  logout: () => void;
  open: (kind: string, row: Row) => void;
};
// Some mobile browsers fall back to US English for these locales.
// Format SAST independently of the device's time zone and installed languages.
const calendarNames: Record<string, string[]> = {
  en: [
    "January February March April May June July August September October November December",
    "Sunday Monday Tuesday Wednesday Thursday Friday Saturday",
  ],
  af: [
    "Januarie Februarie Maart April Mei Junie Julie Augustus September Oktober November Desember",
    "Sondag Maandag Dinsdag Woensdag Donderdag Vrydag Saterdag",
  ],
  zu: [
    "Januwari Februwari Mashi Ephreli Meyi Juni Julayi Agasti Septhemba Okthoba Novemba Disemba",
    "ISonto UMsombuluko ULwesibili ULwesithathu ULwesine ULwesihlanu UMgqibelo",
  ],
  xh: [
    "Janyuwari Februwari Matshi Epreli Meyi Juni Julayi Agasti Septemba Okthoba Novemba Disemba",
    "Cawe Mvulo Lwesibini Lwesithathu Lwesine Lwesihlanu Mgqibelo",
  ],
  st: [
    "Pherekgong Hlakola Hlakubele Mmesa Motsheanong Phupjane Phupu Phato Lwetse Mphalane Pudungwana Tshitwe",
    "Sontaha Mantaha Labobedi Laboraro Labone Labohlano Moqebelo",
  ],
};
const sast = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Johannesburg",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export function calendarText(
  value: string | number,
  style: "day" | "month" | "date" | "time" = "time",
) {
  const input = new Date(value);
  if (!Number.isFinite(input.valueOf())) return "—";
  const parts = Object.fromEntries(
    sast.formatToParts(input).map((p) => [p.type, p.value]),
  );
  const { year, day, month, hour, minute } = parts;
  const [months, week] = calendarNames[lang()];
  const name = months.split(" ")[Number(month) - 1];
  const weekday =
    week.split(" ")[new Date(Date.UTC(+year, +month - 1, +day)).getUTCDay()];
  if (style === "day") return weekday + ", " + Number(day) + " " + name;
  if (style === "month") return name.slice(0, 3) + " " + year.slice(-2);
  return (
    Number(day) +
    " " +
    name +
    " " +
    year +
    (style === "time" ? " · " + hour + ":" + minute : "")
  );
}
export const date = (value: string | number) => calendarText(value);
export const percent = (hits: number, total: number) =>
  total ? Math.round((hits * 100) / total) + "%" : "—";
export function rollup(list: Row[], key: string) {
  const groups = new Map<
    string,
    { name: string; hits: number; total: number; excused: number }
  >();
  for (const r of list) {
    const k = r[key],
      group = groups.get(k) || { name: k, hits: 0, total: 0, excused: 0 };
    group.hits += Number(r.hits || 0);
    group.total += Number(r.total || 0);
    group.excused += Number(r.excused || 0);
    groups.set(k, group);
  }
  return Array.from(groups.values());
}
export const risk = (r: Row) =>
  r.needed !== 0 || r.missed >= 3 || r.late >= 3 || r.declining;
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export async function api<T = Row>(action: string, body: Row = {}): Promise<T> {
  const response = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, action }),
  }).catch(() => {
    throw Error(
      "Unable to connect. Check your internet connection and try again.",
    );
  });
  if (response.status === 401 && !["login", "setup", "me"].includes(action))
    window.dispatchEvent(new Event("edutend-session-expired"));
  const result = await response.json().catch(() => {
    throw Error("Service unavailable");
  });
  if (!response.ok)
    throw new ApiError(result.error || "Request failed", response.status);
  return result;
}
export const reason = (e: unknown) =>
  t(e instanceof Error ? e.message : "Request failed");
export function readStore<T>(
  key: string,
  initial: T,
  store: Storage = sessionStorage,
): T {
  try {
    return JSON.parse(store.getItem(key) || "null") ?? initial;
  } catch {
    return initial;
  }
}
export type Controls = Model & {
  filters: Filters;
  filter: (next: Filters) => void;
  execute: (action: string, b?: Row) => Promise<void>;
  notify: (s: string) => void;
  dirty: (v: boolean) => void;
  low: boolean;
  watch: boolean;
  draft?: Row;
  claim?: string;
  receipt?: Row;
};
export const Session = createContext<Controls | null>(null);
export function useSession() {
  return useContext(Session)!;
}
type Children = { children?: React.ReactNode };
export function Panel({
  title,
  children,
  literal = false,
  wide = false,
}: { title: string; literal?: boolean; wide?: boolean } & Children) {
  return (
    <section className={"panel" + (wide ? " wide" : "")}>
      <h2>{literal ? title : t(title)}</h2>
      {children}
    </section>
  );
}
export function Line({
  literal = false,
  label,
  value,
}: {
  label: string;
  literal?: boolean;
  value: React.ReactNode;
}) {
  return (
    <div className="line">
      <strong>{literal ? label : t(label)}</strong>
      <span>{value}</span>
    </div>
  );
}
export function Field({
  label,
  name,
  type = "text",
  ...props
}: {
  label: string;
  name: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label>
      {t(label)}
      <input name={name} type={type} required {...props} />
    </label>
  );
}
export function Select({
  name,
  label,
  list,
  initial,
  optional = false,
}: {
  name: string;
  label: string;
  list: (string | [string, string])[];
  initial?: string;
  optional?: boolean;
}) {
  return (
    <label>
      {t(label)}
      <select name={name} required={!optional} defaultValue={initial ?? ""}>
        <option value="">
          {t(optional ? "Keep current assignment" : "Choose…")}
        </option>
        {list.map((x, i) =>
          typeof x === "string" ? (
            <option key={i} value={x}>
              {t(x)}
            </option>
          ) : (
            <option key={i} value={x[0]}>
              {x[1]}
            </option>
          ),
        )}
      </select>
    </label>
  );
}
export function Module({ items }: { items?: Row[] }) {
  const { data } = useSession();
  return (
    <Select
      name="module"
      label="Module"
      list={(items || data.modules).map((m) => [
        m.id,
        [m.code, m.title, m.term].filter(Boolean).join(" · "),
      ])}
    />
  );
}
export function Form({
  action,
  submit,
  children,
  extra = {},
  onEdit,
}: {
  action: string;
  submit: string;
  extra?: Row;
  onEdit?: (form: HTMLFormElement) => void;
} & Children) {
  const { execute, dirty } = useSession();
  const [busy, set] = useState(false),
    [error, fail] = useState("");
  return (
    <form
      data-action={action}
      onChange={(e) => {
        if (action !== "search") dirty(true);
        onEdit?.(e.currentTarget);
        fail("");
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const fd = new FormData(e.currentTarget),
          b: Row = { ...Object.fromEntries(fd), ...extra };
        if (action === "correct.batch")
          b.marks = fd.getAll("mark").map((value) => JSON.parse(String(value)));
        if (action === "register") b.ids = fd.getAll("present");
        set(true);
        fail("");
        try {
          await execute(action, b);
        } catch (err) {
          fail(reason(err));
        } finally {
          set(false);
        }
      }}
    >
      {children}
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>
        {t(busy ? "Please wait…" : submit)}
      </button>
    </form>
  );
}
export function Button({
  label,
  click,
}: {
  label: string;
  click: () => unknown;
}) {
  const { notify } = useSession();
  const [busy, set] = useState(false);
  return (
    <button
      className="secondary"
      type="button"
      disabled={busy}
      onClick={async () => {
        set(true);
        try {
          await click();
        } catch (e) {
          notify(reason(e));
        } finally {
          set(false);
        }
      }}
    >
      {t(label)}
    </button>
  );
}
export function Pager({
  name,
}: {
  name:
    | "sessions"
    | "logs"
    | "users"
    | "requests"
    | "cases"
    | "inbox"
    | "policies"
    | "overlaps";
}) {
  const { filters, filter, data } = useSession(),
    p = filters[name] || 0;
  if (!p && (data[name]?.length || 0) <= 25) return null;
  const page = (n: number) => filter({ ...filters, [name]: n });
  return (
    <div className="actions pages">
      {p > 0 && <Button label="Previous" click={() => page(p - 1)} />}
      {t("Page")} {p + 1}
      {(data[name]?.length || 0) > 25 && (
        <Button label="Next" click={() => page(p + 1)} />
      )}
    </div>
  );
}

// Translate only known system messages. Preserve lecturer text and module labels.
export function noticeText(body: string) {
  if (!body) return body;
  if (
    body === "A new student request needs review." ||
    body === "A case has been assigned to you in Student services."
  )
    return t(body);
  const request =
    /^Your request is now (reviewing|contacted|support plan|closed)\. View the response in Student services\.$/.exec(
      body,
    );
  if (request)
    return t("Request status · #. View the reply in Student services.").replace(
      "#",
      t(request[1]),
    );
  const decision =
    /^Absence request (approved|rejected)\. See Requests for details\.$/.exec(
      body,
    );
  if (decision)
    return t("Absence request · #. See Requests for details.").replace(
      "#",
      t(decision[1]),
    );
  const mark = /^(.+) · (present|late) recorded$/.exec(body);
  if (mark) return [mark[1], t("Attendance recorded"), t(mark[2])].join(" · ");
  const cancel =
    /^(.+ · .+) was cancelled\. It is excluded from attendance\.$/.exec(body);
  if (cancel)
    return (
      cancel[1] +
      " · " +
      t("This class was cancelled and does not count towards attendance.")
    );
  return body;
}
