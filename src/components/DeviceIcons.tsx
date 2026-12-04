import { Box, BrickWall, EthernetPort, HardDrive, RadioTower, Router, Server, Wifi } from "lucide-react";
import type { ReactNode } from "react";
import type { DeviceKind } from "../core/devices";

/** Icona per tipo di dispositivo (inventario, collegamenti, diagrammi). */
export const KIND_ICON: Record<DeviceKind, (p: { size?: number; className?: string }) => ReactNode> = {
  firewall: (p) => <BrickWall {...p} />,
  switch: (p) => <EthernetPort {...p} />,
  router: (p) => <Router {...p} />,
  ap: (p) => <Wifi {...p} />,
  wlc: (p) => <RadioTower {...p} />,
  server: (p) => <Server {...p} />,
  storage: (p) => <HardDrive {...p} />,
  other: (p) => <Box {...p} />,
};
