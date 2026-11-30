import {
  Activity,
  AppWindow,
  Antenna,
  BadgeCheck,
  Bot,
  BrickWall,
  Box,
  Boxes,
  Bug,
  Building2,
  Cable,
  Cctv,
  Cloud,
  CloudCog,
  Container,
  Cpu,
  Database,
  DatabaseZap,
  EthernetPort,
  Eye,
  Fingerprint,
  FlaskConical,
  Gauge,
  Globe,
  GlobeLock,
  HardDrive,
  Headset,
  IdCard,
  KeyRound,
  Laptop,
  LayoutDashboard,
  Layers,
  Lock,
  Mail,
  MailCheck,
  Monitor,
  MonitorCheck,
  Network,
  Phone,
  Printer,
  Radar,
  Radio,
  RadioTower,
  Router,
  Satellite,
  ScanSearch,
  Server,
  ServerCog,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldHalf,
  Signal,
  Smartphone,
  Split,
  SquareTerminal,
  Unplug,
  User,
  UserCheck,
  Users,
  Waypoints,
  Webhook,
  Wifi,
  Workflow,
  type LucideIcon,
} from "lucide-react";

export type Vendor = "generic" | "fortinet" | "cisco" | "aruba" | "juniper";

/** Colori dei marchi: rosso Fortinet, blu Cisco, arancio Aruba / verde HPE, verde Juniper. */
export const VENDORS: Record<Vendor, { label: string; color: string }> = {
  generic: { label: "Generici", color: "#64748b" },
  fortinet: { label: "Fortinet", color: "#EE3124" },
  cisco: { label: "Cisco", color: "#049FD9" },
  aruba: { label: "HPE Aruba Networking", color: "#FF8300" },
  juniper: { label: "HPE Juniper Networking", color: "#01A982" },
};

export type DeviceGroup = "Sicurezza" | "Accesso e identità" | "Rete" | "Wireless" | "Server e cloud" | "Gestione e monitoraggio" | "Utenti e dispositivi";

export interface DeviceDef {
  label: string;
  icon: LucideIcon;
  color: string;
  group: DeviceGroup;
  vendor: Vendor;
  /** parole aggiuntive per la ricerca */
  keywords?: string;
}

const G = (label: string, icon: LucideIcon, color: string, group: DeviceGroup, keywords?: string): DeviceDef => ({ label, icon, color, group, vendor: "generic", keywords });
const V = (vendor: Exclude<Vendor, "generic">) => (label: string, icon: LucideIcon, group: DeviceGroup, keywords?: string): DeviceDef => ({ label, icon, color: VENDORS[vendor].color, group, vendor, keywords });
const F = V("fortinet");
const C = V("cisco");
const A = V("aruba");
const J = V("juniper");

export const DEVICES = {
  // ------------------------------------------------------------ generici
  firewall: G("Firewall", BrickWall, "#ef4444", "Sicurezza", "ngfw"),
  vpn: G("VPN", KeyRound, "#f97316", "Sicurezza", "ipsec ssl"),
  ids: G("IPS / IDS", ShieldCheck, "#e11d48", "Sicurezza"),
  waf: G("WAF", ShieldHalf, "#dc2626", "Sicurezza", "web application firewall"),
  proxy: G("Proxy / SWG", GlobeLock, "#ea580c", "Sicurezza", "secure web gateway"),
  sandbox: G("Sandbox", FlaskConical, "#c2410c", "Sicurezza", "malware"),
  edr: G("EDR / XDR", Bug, "#b91c1c", "Sicurezza", "endpoint antivirus"),
  ddos: G("Anti-DDoS", ShieldAlert, "#9f1239", "Sicurezza"),
  mailgw: G("Mail gateway", MailCheck, "#d97706", "Sicurezza", "antispam"),
  nac: G("NAC", UserCheck, "#7c3aed", "Accesso e identità", "network access control 802.1x radius"),
  radius: G("RADIUS / AAA", BadgeCheck, "#6d28d9", "Accesso e identità", "tacacs"),
  mfa: G("MFA / Token", Fingerprint, "#8b5cf6", "Accesso e identità", "otp 2fa"),
  idp: G("Identity provider", IdCard, "#7c3aed", "Accesso e identità", "active directory ldap entra azure ad sso"),
  pam: G("PAM", Lock, "#5b21b6", "Accesso e identità", "privileged access"),
  router: G("Router", Router, "#3b82f6", "Rete"),
  switch: G("Switch", EthernetPort, "#0ea5e9", "Rete"),
  l3switch: G("Core switch L3", Network, "#2563eb", "Rete"),
  loadbalancer: G("Load balancer", Split, "#8b5cf6", "Rete", "adc"),
  sdwan: G("SD-WAN", Waypoints, "#0284c7", "Rete"),
  ddi: G("DDI (DNS/DHCP/IPAM)", Globe, "#0f766e", "Rete", "dns dhcp ipam efficientip solidserver infoblox"),
  modem: G("Modem / ONT", Cable, "#64748b", "Rete", "fibra adsl"),
  lte: G("Router 4G/5G", Signal, "#0369a1", "Rete", "lte mobile"),
  internet: G("Internet", Globe, "#64748b", "Rete"),
  mpls: G("MPLS / WAN", Waypoints, "#475569", "Rete"),
  ap: G("Access point", Wifi, "#06b6d4", "Wireless"),
  wlc: G("Wireless controller", Radio, "#0891b2", "Wireless"),
  bridge: G("Ponte radio", RadioTower, "#0e7490", "Wireless"),
  server: G("Server", Server, "#6366f1", "Server e cloud"),
  vm: G("Macchina virtuale", Box, "#7c3aed", "Server e cloud"),
  hypervisor: G("Hypervisor", Layers, "#6d28d9", "Server e cloud", "vmware esxi proxmox hyper-v"),
  container: G("Container", Container, "#0d9488", "Server e cloud", "docker kubernetes"),
  database: G("Database", Database, "#059669", "Server e cloud"),
  storage: G("Storage / NAS", HardDrive, "#475569", "Server e cloud", "san"),
  backup: G("Backup", DatabaseZap, "#047857", "Server e cloud", "veeam"),
  cloud: G("Cloud", Cloud, "#0ea5e9", "Server e cloud", "aws azure gcp oci"),
  app: G("Applicazione", AppWindow, "#4f46e5", "Server e cloud", "web app"),
  api: G("API", Webhook, "#4338ca", "Server e cloud"),
  mail: G("Mail server", Mail, "#d97706", "Server e cloud", "exchange"),
  monitoring: G("Monitoraggio / SIEM", Activity, "#db2777", "Gestione e monitoraggio", "siem log"),
  soar: G("SOAR / automazione", Workflow, "#be185d", "Gestione e monitoraggio"),
  mgmt: G("Console di gestione", LayoutDashboard, "#9333ea", "Gestione e monitoraggio", "manager"),
  jump: G("Jump host", SquareTerminal, "#475569", "Gestione e monitoraggio", "bastion"),
  ai: G("AI / LLM", Bot, "#7c3aed", "Gestione e monitoraggio", "mcp agent"),
  pc: G("PC", Monitor, "#475569", "Utenti e dispositivi"),
  laptop: G("Laptop", Laptop, "#475569", "Utenti e dispositivi"),
  phone: G("Smartphone", Smartphone, "#475569", "Utenti e dispositivi"),
  voip: G("Telefono IP", Phone, "#475569", "Utenti e dispositivi"),
  printer: G("Stampante", Printer, "#475569", "Utenti e dispositivi"),
  camera: G("Telecamera", Cctv, "#475569", "Utenti e dispositivi"),
  iot: G("IoT / OT", Cpu, "#65a30d", "Utenti e dispositivi", "scada plc"),
  user: G("Utente", User, "#64748b", "Utenti e dispositivi"),
  users: G("Gruppo di utenti", Users, "#64748b", "Utenti e dispositivi"),
  guest: G("Ospite", Headset, "#64748b", "Utenti e dispositivi", "guest"),
  site: G("Sede", Building2, "#64748b", "Utenti e dispositivi", "filiale branch"),

  // ------------------------------------------------------------ Fortinet
  fortigate: F("FortiGate", BrickWall, "Sicurezza", "ngfw firewall fgt"),
  fortigatevm: F("FortiGate VM", Box, "Sicurezza", "firewall virtuale cloud"),
  fortiproxy: F("FortiProxy", GlobeLock, "Sicurezza", "swg"),
  fortiweb: F("FortiWeb", ShieldHalf, "Sicurezza", "waf"),
  fortimail: F("FortiMail", MailCheck, "Sicurezza", "mail gateway"),
  fortisandbox: F("FortiSandbox", FlaskConical, "Sicurezza"),
  fortiedr: F("FortiEDR", Bug, "Sicurezza", "edr xdr"),
  fortiddos: F("FortiDDoS", ShieldAlert, "Sicurezza"),
  fortindr: F("FortiNDR", Radar, "Sicurezza", "ndr"),
  fortideceptor: F("FortiDeceptor", Eye, "Sicurezza", "deception honeypot"),
  fortisase: F("FortiSASE", CloudCog, "Sicurezza", "sase sse ztna"),
  fortinac: F("FortiNAC", UserCheck, "Accesso e identità", "nac"),
  fortiauthenticator: F("FortiAuthenticator", BadgeCheck, "Accesso e identità", "radius ldap sso"),
  fortitoken: F("FortiToken", Fingerprint, "Accesso e identità", "mfa otp"),
  fortipam: F("FortiPAM", Lock, "Accesso e identità", "pam"),
  forticlient: F("FortiClient", MonitorCheck, "Accesso e identità", "vpn ztna endpoint"),
  fortiswitch: F("FortiSwitch", EthernetPort, "Rete", "switch"),
  fortiextender: F("FortiExtender", Signal, "Rete", "lte 5g"),
  fortiadc: F("FortiADC", Split, "Rete", "load balancer"),
  fortiap: F("FortiAP", Wifi, "Wireless", "access point"),
  fortimanager: F("FortiManager", LayoutDashboard, "Gestione e monitoraggio", "fmg"),
  fortianalyzer: F("FortiAnalyzer", Gauge, "Gestione e monitoraggio", "faz log"),
  fortisiem: F("FortiSIEM", Activity, "Gestione e monitoraggio", "siem"),
  fortisoar: F("FortiSOAR", Workflow, "Gestione e monitoraggio", "soar"),
  forticlientems: F("FortiClient EMS", ServerCog, "Gestione e monitoraggio", "ems"),
  fortimonitor: F("FortiMonitor", Activity, "Gestione e monitoraggio"),

  // ------------------------------------------------------------ Cisco
  ciscofirewall: C("Secure Firewall", BrickWall, "Sicurezza", "firepower ftd ngfw"),
  ciscoasa: C("ASA", Shield, "Sicurezza", "firewall"),
  ciscoumbrella: C("Umbrella", CloudCog, "Sicurezza", "dns sse sase"),
  ciscoemail: C("Secure Email", MailCheck, "Sicurezza", "esa"),
  ciscowsa: C("Secure Web Appliance", GlobeLock, "Sicurezza", "wsa proxy"),
  ciscondr: C("Secure Network Analytics", Radar, "Sicurezza", "stealthwatch ndr"),
  ciscoxdr: C("XDR", Bug, "Sicurezza", "secure endpoint amp"),
  ciscoise: C("ISE", UserCheck, "Accesso e identità", "nac identity services engine radius tacacs 802.1x"),
  ciscoduo: C("Duo", Fingerprint, "Accesso e identità", "mfa"),
  ciscosecureclient: C("Secure Client", MonitorCheck, "Accesso e identità", "anyconnect vpn"),
  ciscorouter: C("Catalyst 8000 / ISR", Router, "Rete", "router edge"),
  ciscoasr: C("ASR", Router, "Rete", "router"),
  ciscoswitch: C("Catalyst 9200/9300", EthernetPort, "Rete", "switch access"),
  ciscocore: C("Catalyst 9500", Network, "Rete", "core switch"),
  cisconexus: C("Nexus", Boxes, "Rete", "data center switch"),
  ciscosdwan: C("Catalyst SD-WAN", Waypoints, "Rete", "viptela vedge cedge"),
  merakimx: C("Meraki MX", BrickWall, "Rete", "sd-wan firewall"),
  merakims: C("Meraki MS", EthernetPort, "Rete", "switch"),
  ciscoap: C("Catalyst AP", Wifi, "Wireless", "access point"),
  merakimr: C("Meraki MR", Wifi, "Wireless", "access point"),
  ciscowlc: C("Catalyst 9800 WLC", Radio, "Wireless", "wireless controller"),
  ciscoucs: C("UCS", Server, "Server e cloud", "server"),
  ciscofmc: C("Firewall Management Center", LayoutDashboard, "Gestione e monitoraggio", "fmc"),
  ciscocatcenter: C("Catalyst Center", LayoutDashboard, "Gestione e monitoraggio", "dna center"),
  ciscosdwanmgr: C("SD-WAN Manager", ServerCog, "Gestione e monitoraggio", "vmanage"),
  merakidash: C("Meraki Dashboard", Cloud, "Gestione e monitoraggio"),
  thousandeyes: C("ThousandEyes", ScanSearch, "Gestione e monitoraggio", "monitoraggio"),
  ciscoipphone: C("Telefono IP", Phone, "Utenti e dispositivi", "cucm webex voip"),

  // ------------------------------------------------------------ HPE Aruba Networking
  clearpass: A("ClearPass", UserCheck, "Accesso e identità", "nac policy manager radius 802.1x"),
  arubasse: A("SSE", CloudCog, "Sicurezza", "axis ztna sase"),
  arubacx: A("CX 6000/6300", EthernetPort, "Rete", "switch access"),
  arubacxcore: A("CX 8000/10000", Network, "Rete", "core switch"),
  arubaedgeconnect: A("EdgeConnect", Waypoints, "Rete", "sd-wan silver peak"),
  arubagateway: A("Gateway", Router, "Rete", "mobility gateway 9000 7000"),
  arubaap: A("Access point", Wifi, "Wireless", "ap"),
  arubacontroller: A("Mobility Conductor", Radio, "Wireless", "controller"),
  arubacentral: A("Central", Cloud, "Gestione e monitoraggio", "aruba central"),
  arubauxi: A("UXI sensor", Antenna, "Gestione e monitoraggio", "sensore"),
  proliant: A("HPE ProLiant", Server, "Server e cloud", "server"),
  alletra: A("HPE Alletra", HardDrive, "Server e cloud", "storage nimble"),

  // ------------------------------------------------------------ HPE Juniper Networking
  junipersrx: J("SRX", BrickWall, "Sicurezza", "firewall"),
  juniperex: J("EX", EthernetPort, "Rete", "switch"),
  juniperqfx: J("QFX", Boxes, "Rete", "data center switch"),
  junipermx: J("MX", Router, "Rete", "router"),
  junipermist: J("Mist AP", Wifi, "Wireless", "access point"),
  mistcloud: J("Mist AI", Satellite, "Gestione e monitoraggio", "cloud marvis"),
} satisfies Record<string, DeviceDef>;

export type DeviceKind = keyof typeof DEVICES | "custom";

export const deviceDef = (kind: string): DeviceDef | undefined => (DEVICES as Record<string, DeviceDef>)[kind];

export const GROUPS: DeviceGroup[] = ["Sicurezza", "Accesso e identità", "Rete", "Wireless", "Server e cloud", "Gestione e monitoraggio", "Utenti e dispositivi"];

/** Icone a disposizione per i dispositivi personalizzati (senza immagine importata). */
export const ICON_CHOICES: Record<string, LucideIcon> = {
  server: Server,
  servercog: ServerCog,
  firewall: BrickWall,
  shield: Shield,
  shieldcheck: ShieldCheck,
  lock: Lock,
  key: KeyRound,
  usercheck: UserCheck,
  fingerprint: Fingerprint,
  router: Router,
  switch: EthernetPort,
  network: Network,
  boxes: Boxes,
  waypoints: Waypoints,
  wifi: Wifi,
  radio: Radio,
  signal: Signal,
  globe: Globe,
  cloud: Cloud,
  cloudcog: CloudCog,
  database: Database,
  harddrive: HardDrive,
  box: Box,
  layers: Layers,
  container: Container,
  app: AppWindow,
  dashboard: LayoutDashboard,
  gauge: Gauge,
  activity: Activity,
  radar: Radar,
  workflow: Workflow,
  bot: Bot,
  cpu: Cpu,
  monitor: Monitor,
  laptop: Laptop,
  phone: Phone,
  smartphone: Smartphone,
  printer: Printer,
  camera: Cctv,
  user: User,
  users: Users,
  building: Building2,
  mail: Mail,
  plug: Unplug,
  terminal: SquareTerminal,
};

/** Dispositivo creato dall'utente: icona importata (SVG/PNG) oppure un'icona della raccolta. */
export interface CustomDevice {
  id: string;
  label: string;
  vendor?: string;
  color: string;
  /** data URL di un'immagine importata */
  image?: string;
  /** chiave di ICON_CHOICES */
  icon?: string;
}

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

export const COLORS = ["#64748b", "#6366f1", "#3b82f6", "#0ea5e9", "#10b981", "#65a30d", "#f59e0b", "#f97316", "#ef4444", "#ec4899", "#8b5cf6", "#EE3124", "#049FD9", "#FF8300", "#01A982"];

export const ZONES: { label: string; color: string }[] = [
  { label: "DMZ", color: "#f97316" },
  { label: "LAN interna", color: "#3b82f6" },
  { label: "WAN / Internet", color: "#64748b" },
  { label: "Management (OOB)", color: "#10b981" },
  { label: "Guest", color: "#eab308" },
  { label: "Server farm", color: "#6366f1" },
  { label: "Cloud", color: "#0ea5e9" },
  { label: "Zona", color: "#8b5cf6" },
];
