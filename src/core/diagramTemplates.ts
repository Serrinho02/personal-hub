/** Modelli iniziali per i diagrammi (formato draw.io). */

const wrap = (cells: string) => `<mxfile><diagram name="Pagina-1" id="p1"><mxGraphModel dx="1000" dy="700" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1169" pageHeight="827" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel></diagram></mxfile>`;

const v = (id: string, value: string, style: string, x: number, y: number, w: number, h: number, parent = "1") =>
  `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="${parent}"><mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/></mxCell>`;
const e = (id: string, value: string, src: string, dst: string, style = "endArrow=none;html=1;strokeWidth=2;strokeColor=#64748B;fontSize=11;labelBackgroundColor=#FFFFFF;") =>
  `<mxCell id="${id}" value="${value}" style="${style}" edge="1" parent="1" source="${src}" target="${dst}"><mxGeometry relative="1" as="geometry"/></mxCell>`;

const label = "verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;";
const cisco = (icon: string) => `shape=mxgraph.cisco19.rect;prIcon=${icon};fillColor=#FAFAFA;strokeColor=#005073;aspect=fixed;${label}`;
const net = (shape: string, fill = "#2875E2") => `shape=mxgraph.networks.${shape};fillColor=${fill};strokeColor=#ffffff;gradientColor=none;aspect=fixed;${label}`;
const zone = (fill: string, stroke: string) => `rounded=1;arcSize=4;dashed=1;dashPattern=6 4;fillColor=${fill};strokeColor=${stroke};verticalAlign=top;align=left;spacingLeft=10;spacingTop=4;fontStyle=1;fontSize=12;fontColor=${stroke};html=1;container=1;collapsible=0;`;

export const EMPTY_DIAGRAM = wrap("");

export const NETWORK_TEMPLATE = wrap(
  [
    v("z1", "DMZ", zone("#FFF7ED", "#C2410C"), 430, 40, 300, 160),
    v("z2", "LAN interna", zone("#EFF6FF", "#1D4ED8"), 430, 240, 300, 220),
    v("z3", "Rete di management (OOB)", zone("#F0FDF4", "#15803D"), 60, 300, 300, 160),
    v("inet", "Internet", net("cloud", "#94A3B8"), 40, 110, 100, 60),
    v("fw", "FortiGate (HA)", cisco("firewall"), 230, 105, 64, 64),
    v("web", "Web server", net("server"), 580, 90, 40, 54),
    v("core", "Core switch", cisco("l3_switch"), 470, 300, 64, 64),
    v("srv", "AD / DNS", net("server"), 640, 280, 40, 54),
    v("pc", "Client", net("pc"), 630, 370, 60, 48),
    v("mgmt", "Switch di management", cisco("l2_switch"), 150, 350, 64, 64),
    e("e1", "WAN", "inet", "fw"),
    e("e2", "VLAN 10", "fw", "web"),
    e("e3", "VLAN 20", "fw", "core"),
    e("e4", "", "core", "srv"),
    e("e5", "", "core", "pc"),
    e("e6", "MGMT", "fw", "mgmt", "edgeStyle=orthogonalEdgeStyle;exitX=0;exitY=0.5;entryX=0.5;entryY=0;endArrow=none;html=1;strokeWidth=2;strokeColor=#15803D;dashed=1;fontSize=11;labelBackgroundColor=#FFFFFF;"),
  ].join(""),
);

const box = "rounded=1;whiteSpace=wrap;html=1;fillColor=#EEF2FF;strokeColor=#4F46E5;fontSize=12;";
const arrow = "edgeStyle=orthogonalEdgeStyle;rounded=1;html=1;endArrow=block;endFill=1;strokeColor=#475569;fontSize=11;labelBackgroundColor=#FFFFFF;";

export const FLOW_TEMPLATE = wrap(
  [
    v("s", "Richiesta ricevuta", "ellipse;whiteSpace=wrap;html=1;fillColor=#DCFCE7;strokeColor=#16A34A;fontSize=12;", 300, 20, 160, 50),
    v("a", "Analisi della richiesta", box, 300, 110, 160, 56),
    v("d", "Approvata?", "rhombus;whiteSpace=wrap;html=1;fillColor=#FEF3C7;strokeColor=#D97706;fontSize=12;", 310, 210, 140, 90),
    v("i", "Implementazione", box, 300, 350, 160, 56),
    v("r", "Notifica del rifiuto", box, 540, 227, 160, 56),
    v("f", "Chiusura", "ellipse;whiteSpace=wrap;html=1;fillColor=#FEE2E2;strokeColor=#DC2626;fontSize=12;", 300, 450, 160, 50),
    e("1", "", "s", "a", arrow),
    e("2", "", "a", "d", arrow),
    e("3", "Sì", "d", "i", arrow),
    e("4", "No", "d", "r", arrow),
    e("5", "", "i", "f", arrow),
    e("6", "", "r", "f", arrow),
  ].join(""),
);

export const TEMPLATES = [
  { id: "empty", title: "Vuoto", description: "Foglio bianco con tutte le librerie di forme", xml: EMPTY_DIAGRAM },
  { id: "network", title: "Schema di rete", description: "Internet, firewall, DMZ, LAN e rete di management", xml: NETWORK_TEMPLATE },
  { id: "flow", title: "Diagramma di flusso", description: "Inizio, attività, decisione, fine", xml: FLOW_TEMPLATE },
];
