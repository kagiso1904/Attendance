import { readOfflineTimetable, saveOfflineTimetable } from "./offline";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Home as HomeIcon,
  Mail,
  ChartColumn,
  ClipboardList,
  Settings,
  Users,
  ShieldCheck,
  HeartHandshake,
  PanelLeft,
  Landmark,
  Plug,
  History,
  GraduationCap,
  FileText,
  QrCode,
} from "lucide-react";
import { Landing } from "./Landing";
import { Access, Brand } from "./access";
import { Sheet } from "./workspace";
import {
  Account,
  ApiError,
  Dashboard,
  Filters,
  Row,
  Session,
  Controls,
  api,
  t,
  locale,
  LocaleContext,
  Language,
  lang,
  reason,
  readStore,
  percent,
  risk,
  rollup,
  date,
  useSession,
  Button,
} from "./core";
import { Admin } from "./admin";
import { Attendance, Detail } from "./attendance";
import {
  Home,
  Insights,
  Support,
  Reports,
  Services,
  Inbox,
  Timetable,
  Requests,
} from "./academic";
const routes: Record<string, [React.ElementType, React.ElementType]> = {
  Overview: [Home, HomeIcon],
  Attendance: [Attendance, ClipboardCheck],
  Timetable: [Timetable, CalendarDays],
  Inbox: [Inbox, Mail],
  Requests: [Requests, ClipboardList],
  "Student services": [Services, GraduationCap],
  Insights: [Insights, ChartColumn],
  Support: [Support, HeartHandshake],
  Reports: [Reports, FileText],
  University: [Admin, Landmark],
  Directory: [Admin, Users],
  Connections: [Admin, Plug],
  Audit: [Admin, History],
  Privacy: [Admin, ShieldCheck],
  Settings: [Admin, Settings],
};
const isFront = document.body.classList.contains("front");
function fieldMessage(event: Event) {
  const el = event.target;
  if (!(
    el instanceof HTMLInputElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLTextAreaElement
  ))
    return;
  el.setCustomValidity("");
  if (event.type !== "invalid" || el.validity.valid) return;
  const v = el.validity;
  let message = t("Invalid field");
  if (el instanceof HTMLSelectElement) message = t("Choose a valid option");
  else if (v.valueMissing) message = t("Complete this field.");
  else if (v.typeMismatch && el.type === "email")
    message = t("Enter a valid email address.");
  else if (v.tooShort)
    message = t("Use at least # characters.").replace(
      "#",
      String(el.minLength),
    );
  else if (el instanceof HTMLInputElement) {
    if (v.rangeUnderflow)
      message = t("Enter a value of at least #.").replace("#", el.min);
    if (v.rangeOverflow)
      message = t("Enter a value no greater than #.").replace("#", el.max);
  }
  el.setCustomValidity(message);
}
function clearAccountDevice(ownerId?: string) {
  try {
    for (const prefix of [
      "edtDraft:",
      "edtClaim:",
      "edtPending:",
      "edtWatch:",
      "edtAlert:",
    ]) {
      if (ownerId) sessionStorage.removeItem(prefix + ownerId);
    }
    localStorage.removeItem("edtSchedule");
  } catch {}
}
function App() {
  useEffect(() => {
    const events = ["invalid", "input", "change"];
    events.forEach((k) => document.addEventListener(k, fieldMessage, true));
    return () =>
      events.forEach((k) =>
        document.removeEventListener(k, fieldMessage, true),
      );
  }, []);
  const [language, setLanguage] = useState(lang);
  useLayoutEffect(() => {
    document.documentElement.lang = locale();
    if (!document.querySelector(".dashboard"))
      document.title =
        "EdUTEND | " +
        t(
          location.pathname.startsWith("/universities")
            ? "For universities"
            : isFront
              ? "Attendance"
              : "Academic attendance portal",
        );
  }, [language]);
  return (
    <LocaleContext.Provider value={setLanguage}>
      {isFront ? <Landing /> : <Portal />}
    </LocaleContext.Provider>
  );
}
function Portal() {
  const [user, set] = useState<Account>(),
    [checking, check] = useState(true);
  useLayoutEffect(() => {
    if (!user || user.must_change)
      document.title =
        "EdUTEND | " +
        t(
          location.pathname.startsWith("/universities")
            ? "For universities"
            : isFront
              ? "Attendance"
              : "Academic attendance portal",
        );
  }, [user]);
  const [message, tell] = useState("");
  const timer = useRef<number>(0);
  function notify(s: string) {
    clearTimeout(timer.current);
    tell(s);
    timer.current = window.setTimeout(() => tell(""), 6500);
  }
  async function refresh() {
    const account = await api<Account>("me");
    readOfflineTimetable(account.id);
    set(account);
  }
  useEffect(() => {
    if (!user) return;
    const revoked = () => {
      clearAccountDevice(user.id);
      set(undefined);
      notify(t("Session expired"));
    };
    window.addEventListener("edutend-session-expired", revoked);
    return () => window.removeEventListener("edutend-session-expired", revoked);
  }, [user?.id]);
  useEffect(() => {
    void refresh()
      .catch((e) => {
        if (e.status !== 401) notify(reason(e));
      })
      .finally(() => check(false));
    return () => clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    if (!user?.session_expiry) return;
    const left = Date.parse(user.session_expiry) - Date.now();
    const warn = window.setTimeout(
      () => notify(t("Your session expires in five minutes. Save your work.")),
      Math.max(0, left - 300000),
    );
    const end = window.setTimeout(
      () => {
        clearAccountDevice(user.id);
        set(undefined);
        notify(t("Session expired"));
      },
      Math.max(0, left),
    );
    return () => {
      clearTimeout(warn);
      clearTimeout(end);
    };
  }, [user?.session_expiry]);
  async function logout() {
    try {
      await api("logout");
      clearAccountDevice(user?.id);
      tell("");
      set(undefined);
      history.replaceState(null, "", "/portal.html");
    } catch (e) {
      notify(reason(e));
    }
  }
  if (checking && location.hash !== "#saved")
    return <main className="loading" aria-busy="true" />;
  return (
    <>
      {!user || user.must_change ? (
        <Access me={user} logout={logout} refresh={refresh} />
      ) : (
        <Workspace
          key={user.id}
          me={user}
          logout={logout}
          notify={notify}
          expire={() => {
            clearAccountDevice(user.id);
            set(undefined);
            notify(t("Session expired"));
          }}
          renew={refresh}
        />
      )}
      <div role="status" aria-live="polite" id="notice">
        {message}
      </div>
    </>
  );
}
type Pending = {
  action: string;
  body: Row;
  state: "waiting" | "sending" | "failed";
  error?: string;
  expires?: number;
};
type Props = {
  me: Account;
  logout: () => void;
  notify: (s: string) => void;
  expire: () => void;
  renew: () => Promise<void>;
};
function Workspace({ me: initial, logout, notify, expire, renew }: Props) {
  const [me, account] = useState(initial),
    [data, snapshot] = useState<Dashboard>();
  useEffect(() => account(initial), [initial]);
  const [tab, page] = useState("Overview"),
    [filters, saveFilter] = useState<Filters>({
      term: localStorage.getItem("edtTerm:" + me.id) || "",
    });
  const [busy, loading] = useState(false),
    [error, fail] = useState("");
  const [modal, display] = useState<{ kind: string; row: Row }>(),
    [receipt, record] = useState<Row>();
  const pendingKey = "edtPending:" + me.id;
  const [pending, queue] = useState<Pending | undefined>(() => {
      const draft = readStore<Row | undefined>(pendingKey, undefined);
      if (
        draft?.action === "register" &&
        draft.body?.queuedBy === me.id &&
        draft.expires > Date.now()
      )
        return {
          action: "register",
          body: draft.body,
          state: "failed",
          expires: draft.expires,
        };
      sessionStorage.removeItem(pendingKey);
    }),
    [online, connect] = useState(navigator.onLine);
  const [watch, alerts] = useState(
      sessionStorage.getItem("edtWatch:" + me.id) === "on",
    ),
    [low, reduce] = useState(localStorage.edtLow === "1");
  const [rev, bump] = useState(0);
  const seq = useRef(0),
    unsaved = useRef(false),
    sending = useRef(false),
    alive = useRef(true);
  const dirty = (v: boolean) => {
    unsaved.current = v;
  };
  const safe = () => !unsaved.current || confirm(t("Discard unsaved changes?"));
  const reset = () => {
    dirty(false);
    display(undefined);
    bump((v) => v + 1);
  };
  function go(dest: string) {
    if (!safe()) return;
    reset();
    page(dest);
    record(undefined);
    window.scrollTo(0, 0);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(".topline h1")
        ?.focus({ preventScroll: true }),
    );
  }
  function open(kind: string, row: Row) {
    if (!safe()) return;
    dirty(false);
    display({ kind, row });
  }
  async function load(next = filters) {
    const id = ++seq.current;
    loading(true);
    fail("");
    try {
      const read = () =>
        api<Dashboard>("dashboard", { ...next, queuedBy: me.id });
      let d: Dashboard;
      try {
        d = await read();
      } catch (e) {
        if (!navigator.onLine || (e instanceof ApiError && e.status < 500))
          throw e;
        await new Promise((resolve) => setTimeout(resolve, 650));
        if (id !== seq.current || !alive.current) return;
        d = await read();
      }
      if (next.term && !d.terms.some((r) => r.term === next.term)) {
        next = {};
        d = await api<Dashboard>("dashboard", { queuedBy: me.id });
      }
      if (id !== seq.current || !alive.current) return;
      localStorage.setItem("edtTerm:" + me.id, next.term || "");
      snapshot(d);
      saveFilter(next);
      const important = d.inbox.find(
        (n) => !n.seen && n.priority === "Important",
      );
      if (
        important &&
        sessionStorage.getItem("edtAlert:" + me.id) !== important.id
      ) {
        notify(t("Important announcement in your inbox."));
        sessionStorage.setItem("edtAlert:" + me.id, important.id);
      }
    } catch (e) {
      if (id !== seq.current) return;
      if (e instanceof ApiError && [401, 403].includes(e.status)) {
        expire();
        return;
      }
      fail(reason(e));
    } finally {
      if (id === seq.current) loading(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    document.body.classList.add("signed");
    void load();
    const network = () => connect(navigator.onLine);
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    window.addEventListener("pageshow", restore);
    return () => {
      alive.current = false;
      seq.current++;
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
      window.removeEventListener("pageshow", restore);
      document.body.classList.remove("signed", "fold");
      delete document.body.dataset.page;
      delete document.body.dataset.palette;
    };
  }, []);
  useLayoutEffect(() => {
    document.body.dataset.page = tab;
    document.body.dataset.palette = data?.brand.palette || "Forest";
    document.title = t(tab) + " | EdUTEND";
  }, [tab, data, lang()]);
  useEffect(() => {
    function prevent(e: BeforeUnloadEvent) {
      if (unsaved.current || pending) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [pending]);
  useEffect(() => {
    if (!watch || low || !online || !data) return;
    let last = "";
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const { items } = await api<{ items: Row[] }>("notices.recent", {
          queuedBy: me.id,
        });
        const fresh = items.find((i) => !data.inbox.some((n) => n.id === i.id));
        if (fresh && fresh.id !== last) {
          last = fresh.id;
          notify(t("New inbox notice. Refresh to read it."));
        }
      } catch {}
    }, 60000);
    return () => clearInterval(timer);
  }, [watch, low, online, data]);
  const draftKey = "edtDraft:" + me.id,
    claimKey = "edtClaim:" + me.id;
  const draft = readStore<Row | undefined>(draftKey, undefined);
  // Expire drafts even when the user stays in the register editor.
  useEffect(() => {
    const clearExpired = () => {
      const saved = readStore<Row | undefined>(draftKey, undefined);
      if (saved && !(saved.expires > Date.now()))
        sessionStorage.removeItem(draftKey);
    };
    clearExpired();
    const interval = setInterval(clearExpired, 30000);
    return () => clearInterval(interval);
  }, [draftKey]);
  useEffect(() => {
    const until = pending?.expires;
    if (!until) return;
    const timer = setTimeout(
      () => {
        sessionStorage.removeItem(draftKey);
        sessionStorage.removeItem(pendingKey);
        if (pending?.state !== "sending") queue(undefined);
        bump((v) => v + 1);
      },
      Math.max(0, until - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [pending]);
  function clearDraft(action: string, b: Row) {
    if (action === "register") sessionStorage.removeItem(draftKey);
    if (action === "request" && b.session === readStore(claimKey, ""))
      sessionStorage.removeItem(claimKey);
  }
  useEffect(() => {
    if (!pending) sessionStorage.removeItem(pendingKey);
    if (!pending || !online || pending.state !== "waiting" || sending.current)
      return;
    if (pending.expires && Date.now() >= pending.expires) {
      queue(undefined);
      notify(t("Check records before resubmitting."));
      return;
    }
    sending.current = true;
    queue({ ...pending, state: "sending" });
    api(pending.action, pending.body)
      .then(async () => {
        if (!alive.current) return;
        clearDraft(pending.action, pending.body);
        queue(undefined);
        notify(t("Submission received"));
        if (!unsaved.current) await load();
      })
      .catch((e) => {
        if (!alive.current) return;
        if (e instanceof ApiError && e.status === 401) {
          queue(undefined);
          expire();
          return;
        }
        queue({ ...pending, state: "failed", error: reason(e) });
      })
      .finally(() => (sending.current = false));
  }, [online, pending]);
  async function execute(action: string, b: Row = {}) {
    if (!data) return;
    switch (action) {
      case "theme":
        localStorage.edtDark = document.body.classList.toggle("dark")
          ? "1"
          : "0";
        return;
      case "low":
        localStorage.edtLow = low ? "0" : "1";
        reduce(!low);
        return;
      case "watch":
        sessionStorage.setItem("edtWatch:" + me.id, watch ? "off" : "on");
        alerts(!watch);
        return;
      case "clear":
        if (pending?.state === "sending") throw Error("Please wait…");
        if (pending && !confirm(t("Discard pending submission"))) return;
        queue(undefined);
        sessionStorage.removeItem(draftKey);
        sessionStorage.removeItem(claimKey);
        localStorage.removeItem("edtSchedule");
        notify(t("Saved timetable and drafts cleared"));
        return;
      case "offline":
        saveOfflineTimetable(
          me.id,
          data.schedule
            .filter((s) => Date.parse(s.starts_at) > Date.now())
            .map((s) => [s.code, Date.parse(s.starts_at), s.room]),
        );
        notify(
          t(
            "Timetable saved. Select View offline timetable on the sign-in page.",
          ),
        );
        return;
      case "claim":
        sessionStorage.setItem(claimKey, JSON.stringify(b.session));
        notify(
          t(
            "Saved in this tab. Reconnect, then open Student services to submit. No attendance recorded.",
          ),
        );
        return;
      case "search":
        return load({ ...filters, search: b.search, users: 0 });
      case "identity": {
        const file = b.logo as File;
        if (file?.size > 18000) throw Error("Choose a PNG up to 18 KB.");
        b.logo =
          file?.size && b.remove !== "yes"
            ? await new Promise((resolve, reject) => {
                const r = new FileReader();
                r.onload = () => resolve(r.result);
                r.onerror = () => reject(Error("Invalid field"));
                r.readAsDataURL(file);
              })
            : "";
        break;
      }
      case "sync": {
        const x = await api("sync.review", { ...b, queuedBy: me.id });
        if (x.missing)
          throw Error(
            "All addresses must belong to active students. No changes saved.",
          );
        if (
          !confirm(
            [
              t("New enrolments") + " · " + x.added,
              t("Reactivate") + " · " + x.restored,
              t("Unchanged") + " · " + x.unchanged,
            ].join("\n"),
          )
        )
          return;
        b.stamp = x.stamp;
        break;
      }
      case "import":
        b.records = b.records
          .trim()
          .split(/\r?\n/)
          .map((line: string) => {
            const [name, email, password] = line.split("\t");
            return { name, email, password };
          });
        break;
      case "checkin":
        if (!navigator.onLine)
          throw Error(
            "You are offline. Your attendance has not been recorded. Ask your lecturer to use the manual register or request a review when you reconnect.",
          );
        break;
      case "correct.batch":
        if (!b.marks.length || b.marks.length > 100)
          throw Error("Select up to 100 students.");
        break;
      case "register":
        if (!b.ids?.length || b.ids.length > 500)
          throw Error("Select 1–500 students");
        break;
    }
    const queued =
      action === "register" ||
      (action === "request" && b.category === "Attendance dispute");
    if (queued && pending)
      throw Error("Finish or discard the pending submission first.");
    if (queued && !navigator.onLine) {
      if (
        confirm(
          t(
            action === "register"
              ? "Send on reconnect? This tab keeps the register for one hour. After reloading, check the register before sending."
              : "Send this once when connected? Keep this tab open. Closing or reloading clears the pending submission.",
          ),
        )
      ) {
        const next: Pending = {
          action,
          body: { ...b, queuedBy: me.id },
          state: "waiting",
        };
        if (action === "register") {
          next.expires = Date.now() + 3600000;
          sessionStorage.setItem(pendingKey, JSON.stringify(next));
        }
        queue(next);
        reset();
      }
      return;
    }
    const prompts: Record<string, string> = {
      "session.close": "Close this attendance session?",
      purge: "Permanently remove expired read notices?",
    };
    if (
      (prompts[action] ||
        [
          "withdraw",
          "correct",
          "correct.batch",
          "sync.undo",
          "import",
          "account.manage",
          "announce",
          "session.cancel",
          "register",
          "resolve",
          "absence.review",
        ].includes(action)) &&
      !confirm(
        t(prompts[action] || "Confirm this update for your institution?"),
      )
    )
      return;
    let r: Row;
    try {
      r = await api(action, { ...b, queuedBy: me.id });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) expire();
      throw e;
    }
    if (!alive.current) return;
    if (action === "password") await renew();
    clearDraft(action, b);
    reset();
    if (action === "checkin" && r.session_id) {
      const session = data.sessions.find((x) => x.id === r.session_id);
      record({ ...session, ...r });
      snapshot({
        ...data,
        inbox: [{ ...r, priority: "Normal", seen: false }, ...data.inbox],
        sessions: data.sessions.map((s) =>
          s.id === r.session_id
            ? { ...s, my_status: r.status, receipt: r.recorded_at }
            : s,
        ),
      });
      if (!matchMedia("(prefers-reduced-motion:reduce)").matches)
        navigator.vibrate?.(50);
      window.scrollTo(0, 0);
      return;
    }
    if (action === "policy") account({ ...me, institution: b.institution });
    if (action === "session.create") {
      page("Attendance");
      display({ kind: "qr", row: { id: r.id, label: b.label } });
    }
    if (
      action === "correct" ||
      action === "correct.batch" ||
      action === "session.close"
    )
      display({ kind: "roster", row: { id: b.session } });
    const confirmation: Record<string, string> = {
      announce: "Announcement sent",
      schedule: "Class scheduled",
      request: "Request submitted",
      absence: "Review requested",
      "absence.review": "Decision saved",
      "session.cancel": "Cancelled class",
      register: "Register submitted",
      "session.close": "Session closed",
      signoutOthers: "Other sign-ins ended",
    };
    notify(t(confirmation[action] || "Saved successfully"));
    await load(
      action === "session.create" ? { ...filters, sessions: 0 } : filters,
    );
  }
  if (!data)
    return (
      <main className={error ? "dashboard" : "loading"} aria-busy={busy}>
        {error && (
          <>
            <p role="alert">{error}</p>
            <button onClick={() => void load()}>{t("Refresh")}</button>
            <button onClick={logout}>{t("Sign out")}</button>
          </>
        )}
      </main>
    );
  const staff = me.role !== "student",
    admin = me.role === "admin";
  const tabs = Object.keys(routes).filter((s) => {
    if (["University", "Directory", "Connections", "Audit"].includes(s))
      return admin;
    if (s === "Support") return staff;
    if (s === "Insights")
      return (
        admin ||
        data.duties.some((d) =>
          ["Dean", "Auditor", "Head of department", "Coordinator"].includes(
            d.duty,
          ),
        )
      );
    return true;
  });
  const totals = rollup(data.summary ?? data.report, "all")[0];
  const metrics = [
    [
      "Attendance",
      percent(totals?.hits, totals?.total),
      t("Default target") + " " + data.target + "%",
      "Reports",
    ],
    [
      "Active classes",
      String(data.activity.active),
      staff ? "Manage sessions" : "Check in",
      "Attendance",
    ],
    ["Absence requests", String(data.pending), "Awaiting review", "Requests"],
    [
      staff ? "Attendance alerts" : "Modules to review",
      String(
        staff
          ? (data.summary?.reduce((n, r) => n + r.alerts, 0) ??
              data.report.filter(risk).length)
          : new Set(data.report.filter(risk).map((r) => r.module_id || r.code))
              .size,
      ),
      staff ? "Review attendance" : "View progress",
      staff ? "Support" : "Reports",
    ],
  ];
  const m: Controls = {
    me,
    data,
    tab,
    tabs,
    metrics,
    date,
    go,
    open,
    logout: () => {
      if (safe() && (!pending || confirm(t("Discard pending submission"))))
        logout();
    },
    filters,
    filter: (next) => {
      if (safe()) {
        reset();
        record(undefined);
        void load(next);
      }
    },
    execute,
    notify,
    dirty,
    low,
    watch,
    draft: draft && draft.expires > Date.now() ? draft : undefined,
    claim: readStore(claimKey, undefined),
    receipt,
  };
  const Page = routes[tabs.includes(tab) ? tab : "Overview"][0];
  return (
    <Session.Provider value={m}>
      <Shell busy={busy} online={online}>
        {error && (
          <p className="wide" role="alert">
            {error}
          </p>
        )}
        {pending && (
          <div className="wide panel" id="pendingSync" role="status">
            {pending.state === "failed"
              ? t("Check records before resubmitting.") +
                " " +
                (pending.error || "")
              : t(
                  pending.state === "waiting"
                    ? "Waiting for connection"
                    : "Please wait…",
                )}{" "}
            {pending.action === "register" && pending.state === "failed" && (
              <>
                <Button
                  label="Review register"
                  click={() => open("roster", { id: pending.body.session })}
                />
                {online && (
                  <Button
                    label="Confirm and submit"
                    click={() => {
                      if (
                        confirm(t("Confirm this update for your institution?"))
                      )
                        queue({ ...pending, state: "waiting" });
                    }}
                  />
                )}
              </>
            )}
            {pending.state !== "sending" && (
              <Button
                label="Discard pending submission"
                click={() => queue(undefined)}
              />
            )}
          </div>
        )}
        <Page key={tab + rev} />
        {modal && (
          <Detail
            key={modal.kind + rev}
            kind={modal.kind}
            row={modal.row}
            close={() => {
              if (safe()) reset();
            }}
          />
        )}
      </Shell>
    </Session.Provider>
  );
}
function Shell({
  busy,
  online,
  children,
}: {
  busy: boolean;
  online: boolean;
  children: React.ReactNode;
}) {
  const m = useSession(),
    { data: d, me, tabs, go, tab, filters, filter } = m;
  const [fold, setFold] = useState(localStorage.edtFold === "1"),
    [search, query] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    document.body.classList.toggle("fold", fold);
    localStorage.edtFold = fold ? "1" : "0";
  }, [fold]);
  useEffect(() => {
    query("");
  }, [tab]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ref.current?.focus();
      }
      if (e.key === "Escape") query("");
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);
  const results = [
    ...tabs.map((x) => [t(x), x]),
    ...d.modules.map((x) => [x.code + " · " + x.title, "Attendance"]),
  ]
    .filter(([n]) => n.toLowerCase().includes(search.trim().toLowerCase()))
    .slice(0, 7);
  const groups: Record<string, string> = {
    Requests: "Student services",
    Reports: "Reports",
    University: "Administration",
    Privacy: "Account",
  };
  const navigation =
    me.role === "admin"
      ? [
          ["Overview", "Overview", "Inbox"],
          ["Academic management", "Attendance", "Timetable", "University"],
          ["People", "Directory"],
          ["Student success", "Requests", "Student services", "Support"],
          ["Reports", "Reports", "Insights"],
          ["Governance", "Connections", "Audit", "Privacy", "Settings"],
        ]
      : [];
  for (const [title, first] of navigation) groups[first] = title;
  if (navigation.length) {
    delete groups.University;
    delete groups.Privacy;
  }
  const ordered = navigation.length
    ? navigation.flatMap((g) => g.slice(1)).filter((k) => tabs.includes(k))
    : tabs;
  return (
    <>
      <a className="skip" href="#app">
        {t("Skip to main content")}
      </a>
      <header>
        <Brand name={d.brand.portal_title} icon={d.brand.emblem} />
        <Language />
        <div id="identity">
          <div id="tray">
            <Sheet m={m} />
          </div>
        </div>
      </header>
      <main id="app" className="dashboard" tabIndex={-1}>
        <aside>
          <div className="asideTitle">
            <span>{t(me.role === "admin" ? "Administrator" : me.role)}</span>
            <button
              className="iconButton"
              aria-label={t("Workspace")}
              id="fold"
              aria-expanded={!fold}
              onClick={() => setFold(!fold)}
            >
              <PanelLeft size={18} />
            </button>
          </div>
          <nav aria-label={t("Workspace")}>
            {ordered.map((s) => {
              const Icon = routes[s][1];
              return (
                <React.Fragment key={s}>
                  {groups[s] && <small>{t(groups[s])}</small>}
                  <button
                    data-id={s}
                    title={t(s)}
                    aria-label={t(s)}
                    aria-current={s === tab ? "page" : "false"}
                    onClick={() => go(s)}
                  >
                    <Icon size={18} />
                    <span>{t(s)}</span>
                  </button>
                </React.Fragment>
              );
            })}
          </nav>
        </aside>
        <article aria-busy={busy}>
          <div className="toolbar">
            <div className="jump">
              <input
                type="search"
                ref={ref}
                placeholder={t("Search modules and pages") + " · Ctrl K"}
                id="jump"
                value={search}
                onChange={(e) => query(e.target.value)}
                aria-label={t("Search modules and pages")}
              />
              <div id="results">
                {search.trim() ? (
                  results.length ? (
                    results.map(([name, dest], i) => (
                      <button
                        key={i}
                        onClick={() => {
                          query("");
                          go(dest);
                        }}
                      >
                        {name}
                      </button>
                    ))
                  ) : (
                    <p>{t("No matches")}</p>
                  )
                ) : null}
              </div>
            </div>
            <span id="network" role="status">
              {!online && t("Offline · Changes are not submitted")}
            </span>
          </div>
          <div className="topline">
            <div>
              <p className="eyebrow">{me.institution}</p>
              <h1 tabIndex={-1}>{t(tab)}</h1>
            </div>
            <div className="actions">
              <label>
                {t("Academic term")}
                <select
                  id="term"
                  value={filters.term || ""}
                  onChange={(e) => filter({ term: e.target.value })}
                >
                  <option value="">{t("All terms")}</option>
                  {d.terms.map((x) => (
                    <option key={x.term} value={x.term}>
                      {x.term}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => filter(filters)}
              >
                {t("Refresh")}
              </button>
            </div>
          </div>
          <div className="grid">{children}</div>
        </article>
        {me.role === "student" && (
          <div
            className="studentDock"
            role="navigation"
            aria-label={t("Student shortcuts")}
          >
            {[
              "Overview",
              "Timetable",
              "Attendance",
              "Inbox",
              "Student services",
            ].map((s, i) => {
              const Icon = i === 2 ? QrCode : routes[s][1];
              return (
                <button
                  key={s}
                  aria-current={s === tab ? "page" : "false"}
                  aria-description={t(i === 2 ? "Check in to class" : s)}
                  onClick={() => go(s)}
                >
                  <Icon size={18} />
                  <span>
                    {t(
                      [
                        "Home",
                        "Class times",
                        lang() === "en" ? "Check in" : "Record",
                        "Messages",
                        "Help",
                      ][i],
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </main>
      <footer>
        <span>EdUTEND 6.1</span>
        <span>{t("South African Standard Time")}</span>
      </footer>
    </>
  );
}
if (!isFront && localStorage.edtDark === "1")
  document.body.classList.add("dark");
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
createRoot(document.getElementById("root")!).render(<App />);
