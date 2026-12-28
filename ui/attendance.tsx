import React, { useRef, useState, useEffect } from "react";
import {
  Field,
  Panel,
  Button,
  Form,
  Module,
  Pager,
  Row,
  api,
  ApiError,
  useSession,
  Select,
  t,
  date,
  reason,
} from "./core";
import { Kind } from "./admin";
import { Table } from "./tables";
import { exportReport } from "./downloads";
type Decoder = typeof import("jsqr").default;
declare global {
  interface Window {
    jsQR?: Decoder;
  }
}
let decodePromise: Promise<Decoder> | undefined;
function decoder() {
  if (!decodePromise)
    decodePromise = new Promise<Decoder>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "/vendor/jsqr.js";
      s.onload = () => {
        if (window.jsQR) resolve(window.jsQR);
        else {
          decodePromise = undefined;
          reject(Error("Camera unavailable"));
        }
      };
      s.onerror = () => {
        decodePromise = undefined;
        reject(Error("Connect to the internet to load this feature."));
      };
      document.head.appendChild(s);
    });
  return decodePromise;
}
function Camera({ close }: { close: () => void }) {
  const video = useRef<HTMLVideoElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const { execute, notify } = useSession();
  useEffect(() => {
    const v = video.current!,
      sheet = dialog.current!;
    sheet.showModal();
    let done = false,
      frame = 0,
      feed: MediaStream | undefined;
    function stop() {
      done = true;
      cancelAnimationFrame(frame);
      feed?.getTracks().forEach((track) => track.stop());
      v.srcObject = null;
    }
    async function scan() {
      if (!navigator.mediaDevices?.getUserMedia)
        throw Error("Camera unavailable");
      const decode = await decoder();
      if (done) return;
      feed = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      if (done) {
        stop();
        return;
      }
      v.srcObject = feed;
      await v.play();
      const canvas = document.createElement("canvas"),
        ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      let previous = 0;
      function tick(now: number) {
        if (done) return;
        if (v.readyState >= 2 && now - previous > 180 && v.videoWidth) {
          previous = now;
          canvas.width = Math.min(720, v.videoWidth);
          canvas.height = Math.round(
            (v.videoHeight * canvas.width) / v.videoWidth,
          );
          let qr: ReturnType<Decoder>;
          try {
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            qr = decode(
              ctx.getImageData(0, 0, canvas.width, canvas.height).data,
              canvas.width,
              canvas.height,
            );
          } catch {
            stop();
            close();
            notify(
              t("Camera scanning unavailable; paste the current code instead"),
            );
            return;
          }
          if (qr) {
            stop();
            close();
            void execute("checkin", { token: qr.data }).catch((e) =>
              notify(reason(e)),
            );
            return;
          }
        }
        frame = requestAnimationFrame(tick);
      }
      if (!done) frame = requestAnimationFrame(tick);
    }
    void scan().catch(() => {
      if (!done) {
        close();
        notify(
          t("Camera scanning unavailable; paste the current code instead"),
        );
      }
    });
    const hide = () => {
      if (document.hidden) {
        stop();
        close();
      }
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", hide);
    return () => {
      stop();
      sheet.close();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", hide);
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="finder"
      aria-label={t("Scan QR code")}
      onCancel={close}
    >
      <video ref={video} autoPlay muted playsInline />
      <button className="secondary" onClick={close}>
        {t("Close")}
      </button>
    </dialog>
  );
}
function Start({ slot, tutor = false }: { slot?: Row; tutor?: boolean }) {
  const { data } = useSession();
  return (
    <Form
      action="session.create"
      extra={
        slot ? { slot: slot.id, module: slot.module_id, label: slot.label } : {}
      }
      submit={
        slot
          ? t("Open session") + " · " + slot.code
          : tutor
            ? "Start tutorial"
            : "Open session"
      }
    >
      {!slot && (
        <>
          <Module items={tutor ? data.tutorModules : data.modules} />
          <Field label="Session title" name="label" />
        </>
      )}
      {slot?.kind ? (
        <>
          <input type="hidden" name="kind" value={slot.kind} />
          <p>{t(slot.kind)}</p>
        </>
      ) : (
        <Kind initial={tutor ? "Tutorial" : "Lecture"} />
      )}
      <Field
        type="number"
        name="minutes"
        label="Duration (minutes)"
        min={1}
        max={240}
        defaultValue={slot || tutor ? 50 : 15}
      />
      <Field
        type="number"
        name="late"
        label="Minutes before a student is marked late"
        min={0}
        max={240}
        defaultValue={slot ? 10 : 5}
      />
      {data.parallelSessions && (
        <fieldset className="securityReview">
          <legend>{t("Parallel class authorisation")}</legend>
          <label className="check">
            <input type="checkbox" name="confirm_parallel" value="yes" />
            {t("Confirm an approved parallel class.")}
          </label>
          <Field
            label="Reason"
            name="parallel_reason"
            maxLength={300}
            required={false}
          />
          <p>
            {t(
              "Only use this for a legitimately approved parallel class. Attendance records remain separate.",
            )}
          </p>
        </fieldset>
      )}
    </Form>
  );
}
export function Attendance() {
  const { me, data, execute, open, low, notify, draft, receipt } = useSession();
  const [camera, setCamera] = useState(false);
  const staff = me.role !== "student";
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setClock(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      {receipt && (
        <section className="receipt wide" role="status">
          <strong>
            {t("Attendance recorded")} · {t(receipt.status)}
          </strong>
          <span>
            {[receipt.code, receipt.label, date(receipt.recorded_at)]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <small>{t("Refresh for updated totals")}</small>
        </section>
      )}
      {staff ? (
        <Panel title="Open attendance session">
          <Start />
        </Panel>
      ) : (
        <Panel title="Check in to class" wide>
          <p>
            {t(
              "Scan the QR code shown by your lecturer or enter the current attendance code.",
            )}
          </p>
          <p className="attendanceAlternative">
            {t(
              "If you cannot use a phone, camera or connection, ask your lecturer to record attendance in the approved manual register.",
            )}
          </p>
          <button
            onClick={() =>
              low
                ? notify(
                    t(
                      "Use the attendance code or turn off low-data mode in Privacy.",
                    ),
                  )
                : setCamera(true)
            }
          >
            {t("Scan QR code")}
          </button>
          {camera && <Camera close={() => setCamera(false)} />}
          <Form action="checkin" submit="Submit attendance">
            <Field
              name="token"
              label="Attendance code"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={220}
            />
          </Form>
        </Panel>
      )}
      {staff && !!data.tutorModules?.length && (
        <Panel title="Tutor sessions">
          <Start tutor />
          {data.tutorSessions?.map((s) => (
            <div key={s.id}>
              <p>{s.label}</p>
              <Button label="Display code" click={() => open("qr", s)} />
              <Button
                label="Close class"
                click={() => execute("session.close", { session: s.id })}
              />
            </div>
          ))}
        </Panel>
      )}
      {staff && draft && (
        <Panel title="Unsubmitted register">
          <Button
            label="Review register"
            click={() => open("register", { id: draft.session })}
          />
        </Panel>
      )}
      {data.overlaps && (
        <Panel wide title="Overlapping classes">
          <p>
            {t(
              "Check both registers with the student before making any correction.",
            )}
          </p>
          <Table
            head={[
              "Student",
              "University ID",
              "Module",
              "Date",
              "Module",
              "Date",
            ]}
            rows={data.overlaps
              .slice(0, 25)
              .map((r) => [
                r.student,
                r.campus_id || "—",
                r.first_code,
                date(r.starts_at),
                r.second_code,
                date(r.second_start),
              ])}
          />
          <Pager name="overlaps" />
        </Panel>
      )}
      {!!data.placements?.length && (
        <Panel title="Placement">
          <Table
            head={["Module", "Term", "Sessions opened", "Session hours"]}
            rows={data.placements.map((x) => [
              x.code,
              x.term,
              x.classes,
              x.hours,
            ])}
          />
          <p>
            {t(
              "Session duration is an estimate. Your university must confirm placement hours.",
            )}
          </p>
        </Panel>
      )}
      <Panel title="Academic modules">
        <Table
          head={["Code", "Module", "Term", "Lecturer"]}
          rows={data.modules.map((m) => [m.code, m.title, m.term, m.lecturer])}
        />
      </Panel>
      <Panel title="Attendance sessions" wide>
        <Table
          head={["Module", "Session", "Date", "Status", "Actions"]}
          rows={data.sessions.slice(0, 25).map((s) => {
            const active = !s.closed_at && Date.parse(s.ends_at) > clock;
            return [
              s.code,
              [s.label, s.receipt && date(s.receipt)]
                .filter(Boolean)
                .join(" · "),
              date(s.starts_at),
              staff
                ? t(s.cancelled ? "Cancelled" : active ? "Open" : "Closed") +
                  " · " +
                  s.attended +
                  "/" +
                  s.enrolled
                : s.my_status,
              s.cancelled ? (
                t("Cancelled")
              ) : (
                <div className="actions">
                  {staff ? (
                    <>
                      {active && (
                        <>
                          <Button label="QR" click={() => open("qr", s)} />
                          <Button
                            label="Close"
                            click={() =>
                              execute("session.close", { session: s.id })
                            }
                          />
                        </>
                      )}
                      <Button label="Roster" click={() => open("roster", s)} />
                      <Button
                        label="Manual register"
                        click={() => open("register", s)}
                      />
                      <Button
                        label="Cancel class"
                        click={() => open("cancel", s)}
                      />
                    </>
                  ) : (
                    <>
                      <Button
                        label="Attendance receipt"
                        click={() => open("receipt", s)}
                      />
                      {s.my_status === "absent" && !s.requested && (
                        <Button
                          label="Request an absence review"
                          click={() => open("absence", s)}
                        />
                      )}
                      {active ? (
                        <Button
                          label="Save draft for review"
                          click={() => execute("claim", { session: s.id })}
                        />
                      ) : (
                        <Button
                          label="Dispute"
                          click={() => open("dispute", s)}
                        />
                      )}
                    </>
                  )}
                </div>
              ),
            ];
          })}
        />
        <Pager name="sessions" />
      </Panel>
    </>
  );
}
function Projector({ row, close }: { row: Row; close: () => void }) {
  const { data, me, execute, notify } = useSession();
  const [qr, set] = useState<Row>(),
    [seconds, tick] = useState(0),
    [error, fail] = useState("");
  const item = data.sessions.find((s) => s.id === row.id) || row;
  useEffect(() => {
    let cancelled = false,
      timeout: number,
      expiry = 0;
    async function update() {
      try {
        const value = await api("qr", { session: row.id });
        if (cancelled) return;
        expiry = Date.now() + value.expires_in * 1000;
        set(value);
        tick(value.expires_in);
        fail("");
        timeout = window.setTimeout(update, value.expires_in * 1000 + 100);
      } catch (e) {
        if (cancelled) return;
        set(undefined);
        fail(reason(e));
        // A revoked, forbidden or closed class must never keep polling.
        if (!(e instanceof ApiError && [401, 403, 404, 409].includes(e.status)))
          timeout = window.setTimeout(update, 5000);
      }
    }
    void update();
    const interval = setInterval(
      () => tick(Math.max(0, Math.ceil((expiry - Date.now()) / 1000))),
      250,
    );
    return () => {
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => {});
      cancelled = true;
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [row.id]);
  return (
    <>
      <p className="eyebrow">{me.institution}</p>
      <h2>
        {item.code} · {item.label}
      </h2>
      {error && <p role="alert">{error}</p>}
      {qr && seconds > 0 ? (
        <>
          <img id="qrimage" src={qr.image} alt={t("Attendance QR code")} />
          <p id="countdown">
            {t("New code in")} {seconds}s
          </p>
          <strong id="live" role="status">
            {t("Attendance recorded for # of % students")
              .replace("#", String(qr.attended))
              .replace("%", String(qr.enrolled))}
          </strong>
          <details>
            <summary>{t("Text code")}</summary>
            <code>{qr.token}</code>
            <Button
              label="Copy attendance code"
              click={async () => {
                try {
                  await navigator.clipboard.writeText(qr.token);
                  notify(t("Attendance code copied"));
                } catch {
                  notify(t("Select and copy the displayed text code."));
                }
              }}
            />
          </details>
        </>
      ) : (
        !error && <p>{t("Updating…")}</p>
      )}
      <Button
        label="Full screen"
        click={() =>
          document.documentElement
            .requestFullscreen?.()
            .catch((e) => fail(reason(e)))
        }
      />
      <Button label="Leave display" click={close} />
      <Button
        label="Close session"
        click={() => execute("session.close", { session: row.id })}
      />
    </>
  );
}
function Roster({ session, manual }: { session: string; manual: boolean }) {
  const { me, draft, filters, data } = useSession();
  const [find, search] = useState("");
  const [chosen, choose] = useState<string[]>([]);
  const [rows, set] = useState<Row[]>(),
    [err, fail] = useState(""),
    [rev, refresh] = useState(0);
  useEffect(() => {
    let stale = false;
    set(undefined);
    fail("");
    choose([]);
    api("roster", { session, queuedBy: me.id })
      .then((r) => {
        if (!stale) set(r.roster);
      })
      .catch((e) => {
        if (!stale) fail(reason(e));
      });
    return () => {
      stale = true;
    };
  }, [session, rev]);
  if (err) return <p role="alert">{err}</p>;
  if (!rows) return <p>{t("Please wait…")}</p>;
  const cancelled =
    rows.some((r) => r.status === "cancelled") ||
    !!data.sessions.find((s) => s.id === session)?.cancelled;
  if (cancelled)
    return (
      <>
        <h2>{t("Session roster")}</h2>
        <p role="status">
          {t(
            "Cancelled class records are read-only and excluded from attendance totals.",
          )}
        </p>
        <Table
          head={["Student", "University ID", "Status"]}
          rows={rows.map((r) => [
            r.name,
            r.campus_id || "—",
            t("Cancelled class"),
          ])}
        />
      </>
    );
  if (manual) {
    if (draft && draft.session !== session)
      return <p>{t("Submit or clear the saved class register first.")}</p>;
    const remaining = rows.filter(
      (x) => ["pending", "absent"].includes(x.status) && !x.recorded,
    );
    return (
      <>
        <h2>{t("Lecturer register")}</h2>
        <p>
          {t(
            "Open this register while online. Select the students who are present and keep this tab open until you submit. Existing attendance records will stay unchanged.",
          )}
        </p>
        {remaining.length ? (
          <Form
            action="register"
            extra={{ session }}
            submit="Confirm and submit"
            onEdit={(f) =>
              sessionStorage.setItem(
                "edtDraft:" + me.id,
                JSON.stringify({
                  session,
                  expires: Date.now() + 3600000,
                  ids: new FormData(f).getAll("present"),
                }),
              )
            }
          >
            <label>
              {t("Find")}
              <input
                type="search"
                value={find}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            {remaining.map((x) => (
              <label
                key={x.id}
                hidden={
                  ![x.name, x.campus_id]
                    .join(" ")
                    .toLowerCase()
                    .includes(find.trim().toLowerCase())
                }
                className="check"
              >
                <input
                  type="checkbox"
                  name="present"
                  value={x.id}
                  defaultChecked={!!draft?.ids.includes(x.id)}
                />
                {x.name} {x.campus_id}
              </label>
            ))}
            <Field
              label="Reason for recording attendance manually"
              name="reason"
              maxLength={200}
            />
          </Form>
        ) : (
          <p>{t("All attendance records are complete.")}</p>
        )}
      </>
    );
  }
  return (
    <>
      <h2>{t("Session roster")}</h2>
      <p>
        {["present", "late", "absent", "excused"]
          .map((s) => t(s) + " " + rows.filter((x) => x.status === s).length)
          .join(" · ")}
      </p>
      <div className="actions">
        <Button label="Refresh" click={() => refresh(rev + 1)} />
      </div>
      <Table
        tools
        head={["Student", "University ID", "Email", "Status"]}
        rows={rows.map((r) => [r.name, r.campus_id || "—", r.email, r.status])}
        actions={(matrix, scope) => (
          <div className="actions exportBar">
            <span role="status">
              {t(scope)} · {t("Row count")} {matrix.length - 1}
            </span>
            {matrix.length > 1 && (
              <Button
                label="Export CSV"
                click={async () => {
                  await api("export", {
                    report: "Roster",
                    format: "roster",
                    scope,
                    count: matrix.length - 1,
                    term: filters.term,
                    queuedBy: me.id,
                  });
                  const item = data.sessions.find((s) => s.id === session);
                  await exportReport(
                    "csv",
                    "Roster",
                    matrix,
                    me,
                    filters,
                    scope,
                    [item?.code || "", item?.label || "", session],
                  );
                }}
              />
            )}
          </div>
        )}
      />
      <details>
        <summary>{t("Bulk corrections")}</summary>
        <Form
          action="correct.batch"
          extra={{ session }}
          onEdit={(f) =>
            choose(
              new FormData(f)
                .getAll("mark")
                .map((v) => JSON.parse(String(v)).id),
            )
          }
          submit="Save correction to the audit log"
        >
          <p>{t("Select up to 100 students.")}</p>
          <label>
            {t("Find")}
            <input
              type="search"
              value={find}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div role="status">
            <strong>
              {t("Selected")} · {chosen.length}
            </strong>
            <p>
              {rows
                .filter((r) => chosen.includes(r.id))
                .map((r) => r.name + " · " + (r.campus_id || r.email))
                .join(", ")}
            </p>
          </div>
          <div className="batchList">
            {rows.map((r) => (
              <label
                className="check"
                key={r.id}
                hidden={
                  ![r.name, r.campus_id, r.email]
                    .join(" ")
                    .toLowerCase()
                    .includes(find.trim().toLowerCase())
                }
              >
                <input
                  type="checkbox"
                  name="mark"
                  value={JSON.stringify({
                    id: r.id,
                    status: r.status,
                    stamp: r.stamp,
                  })}
                />
                {r.name} · {r.campus_id || r.email} · {t(r.status)}
              </label>
            ))}
          </div>
          <Select
            label="Status"
            name="status"
            list={["present", "late", "absent", "excused"]}
          />
          <Field name="reason" label="Reason" maxLength={500} />
        </Form>
      </details>
      <Form
        action="correct"
        extra={{ session }}
        submit="Save correction to the audit log"
      >
        <Select
          label="Student"
          name="student"
          list={rows.map((x) => [x.id, x.name + " · " + x.email])}
        />
        <Select
          label="Status"
          name="status"
          list={["present", "late", "absent", "excused"]}
        />
        <Field name="reason" label="Reason" maxLength={500} />
      </Form>
    </>
  );
}
function Receipt({ session }: { session: string }) {
  const { me, filters } = useSession();
  const [data, set] = useState<Row>();
  const [error, fail] = useState("");
  useEffect(() => {
    let active = true;
    api("receipt", { session, queuedBy: me.id })
      .then((r) => {
        if (active) set(r);
      })
      .catch((e) => {
        if (active) fail(reason(e));
      });
    return () => {
      active = false;
    };
  }, [session, me.id]);
  if (error) return <p role="alert">{error}</p>;
  if (!data?.item) return <p role="status">{t("Please wait…")}</p>;
  const { item, history } = data;
  const captions: Record<string, string> = {
    checkin: "Class check-in",
    register: "Manual register",
    correct: "Attendance correction",
    "correct.batch": "Attendance correction",
    "absence.review": "Review absence requests",
  };
  const records = history.map((r: Row) => [
    date(r.created_at),
    t(captions[r.action]),
    t(r.status),
  ]);
  const head = ["Time", "Action", "Status"];
  return (
    <>
      <h2>{t("Attendance receipt")}</h2>
      <p>
        {me.institution} · {me.name}
      </p>
      <p>
        {item.code} · {item.label} · {date(item.starts_at)}
      </p>
      <p>
        {t("Status")} · <strong>{t(item.status)}</strong>
      </p>
      <p>
        {t("Record ID")} · {session}
      </p>
      <Table head={head} rows={records} />
      <Button
        label="Print / PDF"
        click={async () => {
          await api("export", {
            format: "pdf",
            report: "Attendance receipt",
            queuedBy: me.id,
          });
          await exportReport(
            "pdf",
            "Attendance receipt",
            [
              head.map(t),
              [
                date(item.starts_at),
                item.code + " · " + item.label,
                t(item.status),
              ],
              ...records,
            ],
            me,
            { ...filters, term: item.term },
            "All",
            [me.name, item.id],
          );
        }}
      />
    </>
  );
}
export function Detail({
  kind,
  row,
  close,
}: {
  kind: string;
  row: Row;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const session = row.id;
  return (
    <dialog
      id="detail"
      ref={ref}
      className={kind === "qr" ? "hall panel" : "panel editor"}
      aria-label={t("Details")}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      {kind !== "qr" && (
        <button className="secondary closeDetail" onClick={close}>
          {t("Close")}
        </button>
      )}
      {kind === "receipt" && <Receipt session={session} />}
      {kind === "qr" && <Projector row={row} close={close} />}
      {kind === "start" && (
        <>
          <h2>
            {row.code} · {row.label}
          </h2>
          <Start slot={row} />
        </>
      )}
      {(kind === "register" || kind === "roster") && (
        <Roster session={session} manual={kind === "register"} />
      )}
      {kind === "note" && (
        <>
          <h2>
            {row.student} · {row.code}
          </h2>
          <Form
            action="followup"
            extra={{ student: row.student_id, module: row.module_id }}
            submit="Save note"
          >
            <Field
              label="Next review"
              name="due"
              type="date"
              required={false}
            />
            <Field label="Private staff note" name="note" maxLength={500} />
            <Select label="State" name="state" list={["Open", "Resolved"]} />
          </Form>
        </>
      )}
      {["review", "dispute"].includes(kind) && (
        <>
          <h2>
            {t(
              kind === "review"
                ? "Request an attendance review"
                : "Dispute attendance",
            )}
          </h2>
          <Form
            action="request"
            submit="Send for review"
            extra={{ session, category: "Attendance dispute" }}
          >
            <Field
              name="detail"
              maxLength={500}
              label={
                kind === "review"
                  ? "Explain the connection issue"
                  : "What needs correcting?"
              }
            />
          </Form>
        </>
      )}
      {["cancel", "absence"].includes(kind) && (
        <>
          <h2>
            {t(
              kind === "cancel"
                ? "Cancel class and exclude it from reports"
                : "Request an excused absence",
            )}
          </h2>
          <Form
            action={kind === "cancel" ? "session.cancel" : "absence"}
            extra={{ session }}
            submit={kind === "cancel" ? "Cancel this class" : "Submit request"}
          >
            {kind === "absence" && (
              <p>
                {t(
                  "Do not enter medical documents or sensitive personal details. Use your university’s approved confidential support route.",
                )}
              </p>
            )}
            <Field label="Reason" name="reason" maxLength={500} />
          </Form>
        </>
      )}
    </dialog>
  );
}
