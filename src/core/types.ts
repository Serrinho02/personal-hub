import type { Device, DeviceKindDef } from "./devices";
import type { IpSubnet } from "./ipam";
/** Data locale "YYYY-MM-DD". */
export type ISODate = string;
/** Data e ora locali "YYYY-MM-DDTHH:mm". */
export type LocalDateTime = string;

export type Priority = 0 | 1 | 2 | 3 | 4; // nessuna, bassa, media, alta, urgente
export type TaskStatus = "todo" | "doing" | "waiting" | "done" | "cancelled";
export type ProjectStatus = "planned" | "active" | "paused" | "done" | "archived";
export type NoteKind = "note" | "meeting" | "reference" | "folder" | "pdf" | "email";

/** Annotazioni di un PDF, salvate a parte: il file originale non viene mai modificato. */
export interface PdfAnnotation {
  id: string;
  page: number;
  type: "highlight" | "ink" | "text" | "comment" | "cover";
  color: string;
  /** coordinate normalizzate 0..1 rispetto alla pagina */
  rect?: { x: number; y: number; w: number; h: number };
  /** evidenziazione del testo selezionato: un rettangolo per riga */
  rects?: { x: number; y: number; w: number; h: number }[];
  points?: { x: number; y: number }[];
  width?: number;
  text?: string;
  /** dimensione del testo relativa all'altezza della pagina */
  size?: number;
  createdAt: string;
}
export type Collection = "tasks" | "projects" | "events" | "notes" | "inbox" | "diagrams" | "devices" | "subnets";

export interface Base {
  id: string;
  rev: number;
  createdAt: string;
  updatedAt: string;
}

export interface Recurrence {
  freq: "daily" | "weekly" | "monthly" | "yearly";
  interval: number;
  /** Solo per weekly: 0 = domenica … 6 = sabato. */
  weekdays?: number[];
  /** fixed: la prossima data segue il calendario; afterDone: parte dal completamento. */
  mode: "fixed" | "afterDone";
}

export interface Reminder {
  id: string;
  /** Orario assoluto. */
  at?: LocalDateTime;
  /** Oppure minuti prima della scadenza (o dell'inizio per un evento). */
  offsetMin?: number;
  firedAt?: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface Attachment {
  id: string;
  name: string;
  kind: "link" | "file";
  /** URL per i link, percorso relativo alla cartella dati per i file. */
  target: string;
  mime?: string;
  size?: number;
}

export interface Waiting {
  who: string;
  since: ISODate;
  followUp?: ISODate;
}

export interface Task extends Base {
  title: string;
  notes: string;
  status: TaskStatus;
  priority: Priority;
  categoryId?: string;
  projectId?: string;
  milestoneId?: string;
  parentId?: string;
  tags: string[];
  people: string[];
  start?: ISODate;
  /** "YYYY-MM-DD" (solo giorno) o "YYYY-MM-DDTHH:mm". */
  due?: string;
  plannedStart?: LocalDateTime;
  plannedEnd?: LocalDateTime;
  /** Minuti stimati. */
  estimate?: number;
  waiting?: Waiting;
  recurrence?: Recurrence;
  seriesId?: string;
  checklist: ChecklistItem[];
  reminders: Reminder[];
  attachments: Attachment[];
  completedAt?: string;
  snoozeCount: number;
  order: number;
  /** "notepad" = annotata al volo dal blocco appunti. */
  origin?: "notepad";
}

export interface Milestone {
  id: string;
  title: string;
  date?: ISODate;
  doneAt?: string;
}

export interface Project extends Base {
  name: string;
  /** progetto padre: i sottoprogetti si annidano senza limiti di livello */
  parentId?: string;
  description: string;
  categoryId?: string;
  status: ProjectStatus;
  priority: Priority;
  start?: ISODate;
  end?: ISODate;
  goals: string;
  color: string;
  milestones: Milestone[];
  notes: string;
  tags: string[];
}

export interface HubEvent extends Base {
  title: string;
  start: LocalDateTime;
  end: LocalDateTime;
  allDay: boolean;
  location: string;
  notes: string;
  projectId?: string;
  categoryId?: string;
  recurrence?: Recurrence;
  /** Minuti di preavviso. */
  reminderOffsets: number[];
  /** Occorrenze già notificate: chiave = data di inizio. */
  firedKeys?: string[];
}

export interface Note extends Base {
  title: string;
  /** Testo semplice della pagina (anteprima e ricerca). */
  body: string;
  /** Contenuto a blocchi dell'editor (formato JSON di TipTap/ProseMirror). */
  doc?: unknown;
  /** Pagina madre: le pagine si possono annidare. */
  parentId?: string;
  icon?: string;
  order?: number;
  kind: NoteKind;
  projectId?: string;
  tags: string[];
  pinned: boolean;
  taskIds: string[];
  /** per i PDF: il file allegato */
  file?: { target: string; name: string; size?: number };
  annotations?: PdfAnnotation[];
  /** per PDF ed email: testo estratto (pagine del PDF, corpo e allegati dell'email) per la ricerca. Assente = da indicizzare. */
  fulltext?: string;
  /** per le email: dati di intestazione per elenco e ricerca (il messaggio completo è nel file) */
  email?: { subject: string; from?: string; to?: string; date?: string; attachments?: number };
}

export interface InboxItem extends Base {
  text: string;
  source: "manual" | "capture" | "widget";
}

export type DiagramEngine = "hub" | "excalidraw" | "drawio";

export interface Diagram extends Base {
  title: string;
  /** Editor con cui è stato creato: su misura, Excalidraw o draw.io. */
  engine: DiagramEngine;
  /** Contenuto per Excalidraw ed editor su misura (JSON). */
  scene?: unknown;
  description: string;
  projectId?: string;
  tags: string[];
  /** File draw.io (XML mxfile), apribile anche con diagrams.net. Solo per engine "drawio". */
  xml: string;
  /** Versione dell'anteprima salvata in attachments/<id>/preview.svg (0 = nessuna). */
  previewRev: number;
}

export interface Category {
  id: string;
  name: string;
  color: string;
}

export interface NotificationSettings {
  enabled: boolean;
  /** Preavviso predefinito per scadenze con orario. */
  dueOffsetMin: number;
  /** Orario dell'avviso per scadenze senza orario. */
  dueDayTime: string;
  /** Orari dei richiami per le attività in ritardo. */
  overdueTimes: string[];
  briefingEnabled: boolean;
  briefingTime: string;
  weeklySummary: boolean;
  quietStart: string;
  quietEnd: string;
}

export interface Settings {
  version: 1;
  theme: "system" | "light" | "dark";
  categories: Category[];
  workDays: number[];
  workStart: string;
  workEnd: string;
  /** Minuti di lavoro pianificabile al giorno. */
  dailyCapacityMin: number;
  notifications: NotificationSettings;
  shortcut: string;
  staleDays: number;
  lastBriefing?: ISODate;
  lastReview?: ISODate;
  lastOverdueNotice?: string;
  lastWeeklySummary?: ISODate;
  /** L'utente ha rimandato l'invito a cifrare i dati. */
  encryptionPromptDismissed?: boolean;
  /** Nome mostrato nel saluto. */
  userName?: string;
  /** Pagina delle note usata dal blocco appunti. */
  notepadNoteId?: string;
  /** Dispositivi creati dall'utente per l'editor di diagrammi. */
  customDevices: CustomDeviceDef[];
  /** Categorie dei dispositivi dell'inventario (vuoto = predefinite). */
  deviceKinds: DeviceKindDef[];
}

export interface CustomDeviceDef {
  id: string;
  label: string;
  vendor?: string;
  color: string;
  image?: string;
  icon?: string;
}

export type AnyItem = Task | Project | HubEvent | Note | InboxItem | Diagram | Device | IpSubnet;

export interface CollectionMap {
  tasks: Task;
  projects: Project;
  events: HubEvent;
  notes: Note;
  inbox: InboxItem;
  diagrams: Diagram;
  devices: Device;
  subnets: IpSubnet;
}
