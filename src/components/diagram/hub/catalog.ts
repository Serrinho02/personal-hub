import {
  Activity,
  BrickWall,
  Box,
  Building2,
  Cctv,
  Cloud,
  Container,
  Cpu,
  Database,
  EthernetPort,
  Globe,
  HardDrive,
  KeyRound,
  Laptop,
  Mail,
  Monitor,
  Network,
  Phone,
  Printer,
  Radio,
  Router,
  Server,
  ShieldCheck,
  Smartphone,
  Split,
  User,
  Wifi,
  type LucideIcon,
} from "lucide-react";

export type DeviceKind =
  | "firewall"
  | "router"
  | "switch"
  | "l3switch"
  | "server"
  | "vm"
  | "container"
  | "database"
  | "storage"
  | "cloud"
  | "internet"
  | "loadbalancer"
  | "vpn"
  | "ids"
  | "ap"
  | "wlc"
  | "pc"
  | "laptop"
  | "phone"
  | "voip"
  | "printer"
  | "camera"
  | "iot"
  | "user"
  | "site"
  | "mail"
  | "monitoring";

export const DEVICES: Record<DeviceKind, { label: string; icon: LucideIcon; color: string; group: "Sicurezza" | "Rete" | "Server e cloud" | "Utenti e dispositivi" }> = {
  firewall: { label: "Firewall", icon: BrickWall, color: "#ef4444", group: "Sicurezza" },
  vpn: { label: "VPN", icon: KeyRound, color: "#f97316", group: "Sicurezza" },
  ids: { label: "IPS / IDS", icon: ShieldCheck, color: "#e11d48", group: "Sicurezza" },
  router: { label: "Router", icon: Router, color: "#3b82f6", group: "Rete" },
  switch: { label: "Switch", icon: EthernetPort, color: "#0ea5e9", group: "Rete" },
  l3switch: { label: "Core switch L3", icon: Network, color: "#2563eb", group: "Rete" },
  loadbalancer: { label: "Load balancer", icon: Split, color: "#8b5cf6", group: "Rete" },
  ap: { label: "Access point", icon: Wifi, color: "#06b6d4", group: "Rete" },
  wlc: { label: "Wireless controller", icon: Radio, color: "#0891b2", group: "Rete" },
  internet: { label: "Internet", icon: Globe, color: "#64748b", group: "Rete" },
  server: { label: "Server", icon: Server, color: "#6366f1", group: "Server e cloud" },
  vm: { label: "Macchina virtuale", icon: Box, color: "#7c3aed", group: "Server e cloud" },
  container: { label: "Container", icon: Container, color: "#0d9488", group: "Server e cloud" },
  database: { label: "Database", icon: Database, color: "#059669", group: "Server e cloud" },
  storage: { label: "Storage / NAS", icon: HardDrive, color: "#475569", group: "Server e cloud" },
  cloud: { label: "Cloud", icon: Cloud, color: "#0ea5e9", group: "Server e cloud" },
  mail: { label: "Mail server", icon: Mail, color: "#d97706", group: "Server e cloud" },
  monitoring: { label: "Monitoraggio / SIEM", icon: Activity, color: "#db2777", group: "Server e cloud" },
  pc: { label: "PC", icon: Monitor, color: "#475569", group: "Utenti e dispositivi" },
  laptop: { label: "Laptop", icon: Laptop, color: "#475569", group: "Utenti e dispositivi" },
  phone: { label: "Smartphone", icon: Smartphone, color: "#475569", group: "Utenti e dispositivi" },
  voip: { label: "Telefono IP", icon: Phone, color: "#475569", group: "Utenti e dispositivi" },
  printer: { label: "Stampante", icon: Printer, color: "#475569", group: "Utenti e dispositivi" },
  camera: { label: "Telecamera", icon: Cctv, color: "#475569", group: "Utenti e dispositivi" },
  iot: { label: "IoT / OT", icon: Cpu, color: "#65a30d", group: "Utenti e dispositivi" },
  user: { label: "Utente", icon: User, color: "#64748b", group: "Utenti e dispositivi" },
  site: { label: "Sede", icon: Building2, color: "#64748b", group: "Utenti e dispositivi" },
};

export type ShapeKind = "rect" | "rounded" | "pill" | "ellipse" | "diamond" | "parallelogram" | "cylinder" | "document" | "text";

export const SHAPES: { kind: ShapeKind; label: string; w: number; h: number }[] = [
  { kind: "pill", label: "Inizio / fine", w: 150, h: 48 },
  { kind: "rounded", label: "Attività", w: 160, h: 60 },
  { kind: "diamond", label: "Decisione", w: 140, h: 90 },
  { kind: "parallelogram", label: "Input / output", w: 160, h: 60 },
  { kind: "document", label: "Documento", w: 150, h: 70 },
  { kind: "cylinder", label: "Dati", w: 110, h: 80 },
  { kind: "rect", label: "Rettangolo", w: 160, h: 60 },
  { kind: "ellipse", label: "Ellisse", w: 140, h: 70 },
  { kind: "text", label: "Testo", w: 160, h: 40 },
];

export const COLORS = ["#64748b", "#6366f1", "#3b82f6", "#0ea5e9", "#10b981", "#65a30d", "#f59e0b", "#f97316", "#ef4444", "#ec4899", "#8b5cf6"];

export const ZONES: { label: string; color: string }[] = [
  { label: "DMZ", color: "#f97316" },
  { label: "LAN interna", color: "#3b82f6" },
  { label: "WAN / Internet", color: "#64748b" },
  { label: "Management (OOB)", color: "#10b981" },
  { label: "Cloud", color: "#0ea5e9" },
  { label: "Zona", color: "#8b5cf6" },
];
