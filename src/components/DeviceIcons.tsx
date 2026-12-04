import {
  Activity,
  Antenna,
  BatteryCharging,
  Box,
  BrickWall,
  Cable,
  Camera,
  Cctv,
  Cloud,
  Container,
  Cpu,
  Database,
  EthernetPort,
  Fingerprint,
  Gauge,
  Globe,
  HardDrive,
  Laptop,
  Lock,
  Monitor,
  Network,
  Phone,
  Plug,
  Printer,
  RadioTower,
  Router,
  Satellite,
  Scale,
  Server,
  ServerCog,
  ShieldCheck,
  Smartphone,
  Split,
  Thermometer,
  Waypoints,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useHub } from "../store/hub";
import { kindDef, type DeviceKind, type DeviceKindDef } from "../core/devices";

/** Icone disponibili per le categorie dei dispositivi (nome → icona, con una descrizione per la scelta). */
export const KIND_ICONS: Record<string, { icon: LucideIcon; label: string }> = {
  firewall: { icon: BrickWall, label: "Firewall" },
  switch: { icon: EthernetPort, label: "Switch" },
  router: { icon: Router, label: "Router" },
  ap: { icon: Wifi, label: "Wi-Fi" },
  wlc: { icon: RadioTower, label: "Antenna / controller" },
  server: { icon: Server, label: "Server" },
  storage: { icon: HardDrive, label: "Disco" },
  other: { icon: Box, label: "Generico" },
  servercog: { icon: ServerCog, label: "Appliance" },
  vm: { icon: Container, label: "Container / VM" },
  cloud: { icon: Cloud, label: "Cloud" },
  database: { icon: Database, label: "Database" },
  cpu: { icon: Cpu, label: "Hardware" },
  shield: { icon: ShieldCheck, label: "Sicurezza" },
  lock: { icon: Lock, label: "Accesso" },
  fingerprint: { icon: Fingerprint, label: "Identità / NAC" },
  balancer: { icon: Split, label: "Bilanciatore" },
  scale: { icon: Scale, label: "Load balancer" },
  network: { icon: Network, label: "Rete" },
  waypoints: { icon: Waypoints, label: "SD-WAN" },
  globe: { icon: Globe, label: "Internet" },
  satellite: { icon: Satellite, label: "Satellite" },
  antenna: { icon: Antenna, label: "Radio" },
  cable: { icon: Cable, label: "Cablaggio" },
  monitor: { icon: Monitor, label: "Postazione" },
  laptop: { icon: Laptop, label: "Portatile" },
  phone: { icon: Phone, label: "Telefono VoIP" },
  smartphone: { icon: Smartphone, label: "Mobile" },
  printer: { icon: Printer, label: "Stampante" },
  camera: { icon: Camera, label: "Telecamera" },
  cctv: { icon: Cctv, label: "Videosorveglianza" },
  ups: { icon: BatteryCharging, label: "UPS" },
  power: { icon: Zap, label: "Alimentazione" },
  plug: { icon: Plug, label: "PDU" },
  sensor: { icon: Thermometer, label: "Sensore" },
  monitoring: { icon: Activity, label: "Monitoraggio" },
  gauge: { icon: Gauge, label: "Misura" },
};

export const iconFor = (name: string): LucideIcon => KIND_ICONS[name]?.icon ?? Box;

/** Icona della categoria di un dispositivo. */
export function KindIcon({ kind, size = 14, className }: { kind: DeviceKind; size?: number; className?: string }) {
  // si aggiorna quando cambiano le categorie nelle impostazioni
  useHub((s) => s.settings.deviceKinds);
  const Icon = iconFor(kindDef(kind).icon);
  return <Icon size={size} className={className} />;
}

/** Categorie in uso, aggiornate dalle impostazioni. */
export function useDeviceKinds(): DeviceKindDef[] {
  return useHub((s) => s.settings.deviceKinds);
}
