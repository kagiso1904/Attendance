// Browser-only examples. No authenticated requests or persistent student data.
let sample, persona;
async function practice(action, b) {
  if (!sample) {
    const role = ["admin", "lecturer", "student"].includes(demo)
      ? demo
      : "student";
    const at = (n) => new Date(Date.now() + n * 86400000).toISOString();
    const names = ["Anele Dube", "Lebo Molefe", "Naledi Dlamini", "Zola Adams"];
    persona = {
      id: "demo-" + role,
      role,
      name:
        role === "admin"
          ? "Thando Mokoena"
          : role === "lecturer"
            ? "Dr Sam Kriel"
            : names[0],
      institution: "Kwezi University · Demo",
    };
    const modules = ["Programming", "Databases", "Networks"].map(
      (title, i) => ({
        title,
        campus: "Mthatha",
        faculty: "Science",
        programme: "BSc Computing",
        cohort: "Group A",
        id: "m" + i,
        term: "2026 · S2",
        department: i === 2 ? "Engineering" : "Computing",
        code: ["CSC201", "DBS202", "NET211"][i],
        lecturer: "Dr Sam Kriel",
      }),
    );
    const report = modules.flatMap((m, i) =>
      names.slice(0, role === "student" ? 1 : 4).map((student, j) => {
        const hits = Math.min(10, [6, 7, 9][i] + j);
        return {
          ...m,
          kind: "Lecture",
          policy_target: 75,
          student,
          student_id: "s" + j,
          module_id: m.id,
          hits,
          total: 10,
          excused: 0,
          needed: Math.max(0, Math.ceil((750 - hits * 100) / 25)),
          late: 0,
          missed: Math.min(3, 10 - hits),
          recent: Array.from({ length: 10 }, (_, k) =>
            k < hits ? "present" : "absent",
          ).join(","),
        };
      }),
    );
    sample = {
      pending: 1,
      devices: 1,
      brand: {
        palette: "Forest",
        contact: "Student affairs · Main campus",
        retention_days: 90,
      },
      inbox: [
        {
          id: "welcome",
          body: "Welcome to the sample campus. Explore your timetable and attendance reports.",
          created_at: at(-1),
          priority: "Normal",
        },
      ],
      duties: [],
      cases:
        role === "student"
          ? []
          : [
              {
                id: "case1",
                student: names[1],
                category: "Academic advice",
                stage: "Reviewing",
                detail:
                  "I missed two tutorials and would like a catch-up plan.",
                module_id: "m1",
                code: "DBS202",
              },
            ],
      rules: modules.map((m) => ({
        ...m,
        kind: "Lecture",
        target: 75,
        grace: 5,
      })),
      executive: modules.map((m, i) => ({
        ...m,
        students: 40,
        total: 100,
        hits: [82, 72, 91][i],
      })),
      activity: { legacy: 0, active: 0 },
      workload: [{ lecturer: "Dr Sam Kriel", classes: 30 }],
      modules,
      report,
      terms: [{ term: modules[0].term }],
      target: 75,
      logs: [],
      notes: [],
      requests: [
        {
          id: "rq",
          student: names[0],
          code: "CSC201",
          label: "Lab 10",
          reason: "Travel delay",
          created_at: at(-1),
          status: "pending",
        },
      ],
      users: [...names, "Dr Sam Kriel"].map((name, i) => ({
        id: "s" + i,
        name,
        email: "demo" + i + "@example.org",
        role: i === 4 ? "lecturer" : "student",
      })),
      schedule: modules.map((m, i) => ({
        ...m,
        module_id: m.id,
        label: m.title + " workshop",
        room: "North " + (101 + i),
        starts_at: at(i + 0.05),
      })),
      sessions: modules.map((m, i) => ({
        ...m,
        module_id: m.id,
        label: "Lab " + (10 - i),
        starts_at: at(-i - 1),
        ends_at: at(-i - 0.9),
        attended: 3,
        enrolled: 4,
        my_status: "absent",
        requested: i === 0,
      })),
      trends: [64, 78, 72, 85].map((hits, i) => ({
        month: "2026-" + String(8 + i).padStart(2, "0"),
        hits,
        total: 100,
      })),
    };
  }
  if (action === "me") return persona;
  if (action === "resolve") {
    Object.assign(
      sample.cases.find((x) => x.id === b.ticket),
      { stage: b.stage, reply: b.reply, due: b.due },
    );
    return {};
  }
  if (action === "duty") {
    sample.duties = sample.duties.filter(
      (d) => d.module_id !== b.module || d.staff_id !== b.staff,
    );
    if (b.duty !== "Remove")
      sample.duties.push({
        staff_id: b.staff,
        module_id: b.module,
        duty: b.duty,
        code: sample.modules.find((m) => m.id === b.module).code,
        name: sample.users.find((u) => u.id === b.staff).name,
      });
    return {};
  }
  if (action === "dashboard")
    return {
      ...sample,
      pending: sample.requests.filter((x) => x.status === "pending").length,
      activity: {
        legacy: 0,
        active: sample.sessions.filter(
          (x) => !x.closed_at && new Date(x.ends_at) > new Date(),
        ).length,
      },
      users: sample.users.filter((u) =>
        (u.name + u.email)
          .toLowerCase()
          .includes((b.search || "").toLowerCase()),
      ),
    };
  if (action === "read") {
    sample.inbox.find((x) => x.id === b.notice).seen = true;
    return {};
  }
  if (action === "identity") {
    sample.brand.portal_title = b.title;
    if (b.remove === "yes" || b.logo) sample.brand.emblem = b.logo;
    return {};
  }
  if (action === "brand") {
    sample.brand = {
      ...sample.brand,
      palette: b.palette,
      contact: b.contact,
      retention_days: b.days,
    };
    return {};
  }
  if (action === "request") {
    sample.cases.push({
      id: crypto.randomUUID(),
      category: b.category,
      stage: "Submitted",
      student: persona.name,
      detail: b.detail,
    });
    return {};
  }
  if (action === "announce") {
    sample.inbox.unshift({
      ...b,
      id: crypto.randomUUID(),
      created_at: new Date(),
    });
    return {};
  }
  if (action === "structure") {
    Object.assign(
      sample.modules.find((m) => m.id === b.module),
      b,
    );
    return {};
  }
  if (action === "rule") {
    sample.rules.unshift({
      ...b,
      code: sample.modules.find((m) => m.id === b.module).code,
    });
    return {};
  }
  if (action === "session.cancel") {
    sample.sessions.find((s) => s.id === b.session).cancelled = true;
    return {};
  }
  if (action === "qr")
    return {
      image: "/practice.svg",
      token: "DEMO",
      expires_in: 30,
      attended: 3,
      enrolled: 4,
    };
  if (action === "session.create") {
    const m = sample.modules.find((m) => m.id === b.module),
      id = crypto.randomUUID();
    sample.sessions.unshift({
      ...m,
      id,
      label: b.label,
      starts_at: new Date(),
      ends_at: new Date(Date.now() + 60000 * b.minutes),
      enrolled: 4,
      attended: 3,
    });
    sample.schedule = sample.schedule.filter((t) => t.id !== b.slot);
    return { id };
  }
  if (action === "session.close")
    sample.sessions.find((r) => r.id === b.session).closed_at = new Date();
  else if (action === "register") {
    const session = sample.sessions.find((s) => s.id === b.session);
    if (!session || session.manual || !b.ids.length)
      throw Error("Review the register");
    session.manual = true;
    session.attended += b.ids.length;
    return {};
  } else if (action === "roster")
    return {
      roster: sample.users
        .slice(0, 4)
        .map((u, i) => ({
          ...u,
          status:
            i || sample.sessions.find((s) => s.id === b.session)?.manual
              ? "present"
              : "absent",
        })),
    };
  else if (action === "checkin" && b.token === "DEMO")
    return {
      status: "present",
      id: crypto.randomUUID(),
      session_id: sample.sessions[0].id,
      recorded_at: new Date(),
      created_at: new Date(),
      body: "Demo attendance recorded",
    };
  else if (action === "absence.review")
    sample.requests.find((r) => r.id === b.request).status = b.status;
  else if (action === "absence") {
    const r = sample.sessions.find((r) => r.id === b.session);
    r.requested = true;
    sample.requests.unshift({
      ...r,
      student: persona.name,
      created_at: new Date(),
      reason: b.reason,
      status: "pending",
    });
  } else if (action === "followup")
    sample.notes.unshift({
      ...sample.report.find(
        (x) => x.student_id === b.student && x.module_id === b.module,
      ),
      state: b.state,
      note: b.note,
      created_at: new Date(),
    });
  else
    throw Error(
      "Practice mode · Try reports, attendance or support. For check-in use DEMO.",
    );
  return {};
}
