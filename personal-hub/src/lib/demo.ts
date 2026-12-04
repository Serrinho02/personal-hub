// @ts-nocheck
/** Dati di esempio per l'anteprima nel browser (mai usati nell'app desktop). */
export function loadDemoData() {
  const pad = (n) => String(n).padStart(2, "0");
  const d = (off, time) => { const x = new Date(); x.setDate(x.getDate() + off); const s = `${x.getFullYear()}-${pad(x.getMonth()+1)}-${pad(x.getDate())}`; return time ? `${s}T${time}` : s; };
  const now = d(0, "10:00:00");
  let n = 0;
  const id = () => "01JDEMO" + String(++n).padStart(19, "0");
  const base = (extra) => ({ id: id(), rev: 1, createdAt: d(-10, "09:00:00"), updatedAt: d(-2, "09:00:00"), ...extra });
  const T = (extra) => base({ notes: "", status: "todo", priority: 0, tags: [], people: [], checklist: [], reminders: [], attachments: [], snoozeCount: 0, order: n, ...extra });
  const p1 = base({ name: "OOBM – migrazione firewall", description: "Migrazione della coppia FortiGate e nuova segmentazione OOB management.", categoryId: "lavoro", status: "active", priority: 3, start: d(-20), end: d(25), goals: "Nuovo cluster in produzione, regole ripulite, documentazione consegnata.", color: "#6366f1", milestones: [{ id: "m1", title: "Design approvato", date: d(-6), doneAt: d(-6, "12:00") }, { id: "m2", title: "Cutover", date: d(6) }, { id: "m3", title: "Consegna documentazione", date: d(20) }], notes: "", tags: [] });
  const p2 = base({ name: "Tesi triennale", description: "Tesi su sicurezza dei sistemi agentici.", categoryId: "universita", status: "active", priority: 2, start: d(-40), end: d(90), goals: "", color: "#0ea5e9", milestones: [{ id: "m4", title: "Indice al relatore", date: d(10) }], notes: "", tags: [] });
  const p3 = base({ name: "Viaggio Lisbona", description: "", categoryId: "personale", status: "planned", priority: 1, color: "#10b981", milestones: [], notes: "", tags: [], goals: "" });
  const tasks = [
    T({ title: "Inviare la documentazione a Pietro", due: d(0, "10:00"), priority: 3, projectId: p1.id, categoryId: "lavoro", people: ["Pietro"], milestoneId: "m2", reminders: [{ id: "r1", offsetMin: 15 }], estimate: 30 }),
    T({ title: "Rinnovare certificato SSL portale guest", due: d(-3), priority: 4, categoryId: "lavoro", estimate: 45, snoozeCount: 2 }),
    T({ title: "Pagare bolletta luce", due: d(-1), priority: 2, categoryId: "personale", tags: ["casa"] }),
    T({ title: "Preparare piano di cutover", due: d(2), priority: 3, projectId: p1.id, categoryId: "lavoro", milestoneId: "m2", estimate: 120, checklist: [{ id: "c1", text: "Backup configurazioni", done: true }, { id: "c2", text: "Finestra di manutenzione", done: false }, { id: "c3", text: "Piano di rollback", done: false }] }),
    T({ title: "Revisione regole policy inter-VDOM", plannedStart: d(0, "14:00"), plannedEnd: d(0, "15:30"), projectId: p1.id, categoryId: "lavoro", estimate: 90, due: d(3) }),
    T({ title: "Risposta del cliente sulle VLAN", status: "waiting", waiting: { who: "Marco (cliente)", since: d(-4), followUp: d(0) }, projectId: p1.id, categoryId: "lavoro" }),
    T({ title: "Scrivere capitolo 2 della tesi", due: d(5), projectId: p2.id, categoryId: "universita", estimate: 180 }),
    T({ title: "Studiare per l'esame di Digital Forensics", due: d(1), priority: 3, categoryId: "universita", recurrence: { freq: "daily", interval: 1, mode: "afterDone" }, estimate: 60 }),
    T({ title: "Report settimanale attività", due: d(3, "09:00"), categoryId: "lavoro", recurrence: { freq: "weekly", interval: 1, weekdays: [1], mode: "fixed" } }),
    T({ title: "Prenotare voli per Lisbona", projectId: p3.id, categoryId: "personale" }),
    T({ title: "Comprare toner stampante", categoryId: "acquisti", updatedAt: d(-30, "09:00:00") }),
    T({ title: "Aggiornare il portfolio su mysites", categoryId: "personale", tags: ["portfolio"] }),
    T({ title: "Configurare backup NAS", status: "done", completedAt: d(-1, "18:00:00"), due: d(-1), categoryId: "personale" }),
    T({ title: "Call di allineamento", status: "done", completedAt: d(-2, "11:00:00"), due: d(-2), categoryId: "lavoro" }),
    T({ title: "Esportare log firewall", status: "done", completedAt: d(-3, "16:00:00"), due: d(-5), categoryId: "lavoro" }),
  ];
  const E = (extra) => base({ allDay: false, location: "", notes: "", reminderOffsets: [15], ...extra });
  const events = [
    E({ title: "Stand-up team", start: d(0, "09:30"), end: d(0, "09:45"), categoryId: "lavoro", recurrence: { freq: "weekly", interval: 1, weekdays: [1,2,3,4,5], mode: "fixed" } }),
    E({ title: "Riunione con il cliente", start: d(0, "16:00"), end: d(0, "17:00"), location: "Teams", projectId: p1.id }),
    E({ title: "Ricevimento relatore", start: d(2, "11:00"), end: d(2, "11:30"), location: "Via Celoria", projectId: p2.id }),
    E({ title: "Dentista", start: d(4, "18:00"), end: d(4, "19:00") }),
  ];
  const notes = [base({ title: "Appunti call OOBM", body: "Decisioni:\n- cutover di notte\n- [ ] chiedere a Pietro accesso console\n- [ ] verificare licenze FortiGuard", kind: "meeting", projectId: p1.id, tags: ["oobm"], pinned: true, taskIds: [] })];
  const inbox = [base({ text: "Idea: dashboard per i log del firewall", source: "capture" }), base({ text: "Numero assistenza Fastweb 192 193", source: "manual" })];
  const map = (arr) => Object.fromEntries(arr.map((x) => [x.id, x]));
  localStorage.setItem("personal-hub-preview", JSON.stringify({ dataDir: "C:\\Users\\Nicola\\OneDrive\\PersonalHub", data: { tasks: map(tasks), projects: map([p1, p2, p3]), events: map(events), notes: map(notes), inbox: map(inbox), diagrams: {} }, trash: [], settings: { version: 1, theme: "light", lastBriefing: d(0) } }));
  return tasks.length;
}
