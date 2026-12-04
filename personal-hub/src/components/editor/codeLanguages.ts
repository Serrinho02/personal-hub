/**
 * Linguaggi per i blocchi di codice: quelli comuni di highlight.js più grammatiche su misura
 * per le configurazioni di rete (FortiOS, Cisco IOS/NX-OS/ASA, Aruba AOS-CX/AOS-S, Juniper Junos).
 */
import type { LanguageFn } from "lowlight";
import { createLowlight } from "lowlight";
import bash from "highlight.js/lib/languages/bash";
import ini from "highlight.js/lib/languages/ini";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import plaintext from "highlight.js/lib/languages/plaintext";
import powershell from "highlight.js/lib/languages/powershell";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import diff from "highlight.js/lib/languages/diff";

/* Parti comuni: indirizzi IPv4/IPv6 con prefisso, MAC, stringhe. */
const IPV4 = { scope: "number", match: /\b(?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?\b/, relevance: 0 };
const IPV6 = { scope: "number", match: /\b(?:[0-9a-fA-F]{1,4}:){2,7}(?::|[0-9a-fA-F]{1,4})(?:\/\d{1,3})?(?=\s|$)/, relevance: 0 };
const MAC = { scope: "number", match: /\b(?:[0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}\b|\b(?:[0-9a-fA-F]{4}\.){2}[0-9a-fA-F]{4}\b/, relevance: 0 };
const DQ = { scope: "string", begin: /"/, end: /"/, contains: [{ match: /\\./ }] };
const NUM = { scope: "number", match: /\b\d+\b/, relevance: 0 };

const fortios: LanguageFn = () => ({
  name: "FortiOS",
  aliases: ["fortigate", "fortinet"],
  case_insensitive: false,
  contains: [
    { scope: "comment", begin: /^\s*#/, end: /$/ },
    { scope: "section", match: /^\s*config\s+[\w\- ]+$/m, relevance: 10 },
    { scope: "keyword", match: /^\s*(?:end|next|abort)\b/m, relevance: 5 },
    { begin: /^\s*edit\b/m, end: /$/, returnBegin: true, contains: [{ scope: "keyword", match: /edit/ }, DQ, NUM], relevance: 5 },
    {
      begin: /^\s*(?:set|unset|append|select|unselect|clear)\b/m,
      end: /$/,
      returnBegin: true,
      relevance: 5,
      contains: [
        { scope: "keyword", match: /\b(?:set|unset|append|select|unselect|clear)\b/ },
        { scope: "attr", match: /(?<=\b(?:set|unset|append|select|unselect|clear)\s+)[\w-]+/ },
        { scope: "literal", match: /\b(?:enable|disable|accept|deny|all|any|none|static|dhcp|always)\b/ },
        DQ,
        IPV4,
        IPV6,
        MAC,
        NUM,
      ],
    },
    { scope: "built_in", match: /^\s*(?:show|get|execute|diagnose|diag|exec)\b.*$/m },
    DQ,
    IPV4,
  ],
});

const CISCO_KW =
  "interface hostname ip ipv6 address no shutdown description switchport mode access trunk allowed vlan native router ospf bgp eigrp rip network neighbor remote-as area passive-interface redistribute route-map access-list access-group permit deny remark any host eq gt lt range established log line con vty aux login local password secret enable username privilege transport input output ssh telnet exec-timeout logging snmp-server ntp server source crypto key generate rsa modulus aaa new-model authentication authorization accounting radius tacacs spanning-tree portfast bpduguard channel-group port-channel lacp standby priority preempt track vrf forwarding definition rd route-target object-group service-policy policy-map class-map class match nat inside outside overload pool static domain-name name-server banner motd boot system clock timezone service timestamps encryption dhcp pool default-router dns-server lease helper-address default-gateway route mtu speed duplex auto negotiation storm-control power inline cdp lldp run receive transmit monitor session destination source end exit write memory copy running-config startup-config show configure terminal do vrrp vsx lag mgmt";

const cisco: LanguageFn = () => ({
  name: "Cisco IOS / Aruba CLI",
  aliases: ["ios", "nxos", "asa", "cisco-ios", "aruba", "aoscx", "arubaos", "procurve", "cli"],
  case_insensitive: true,
  keywords: { $pattern: "[\\w-]+", keyword: CISCO_KW, literal: "enable disable up down full half auto" },
  contains: [
    { scope: "comment", begin: /^\s*!/, end: /$/, relevance: 2 },
    { scope: "meta", match: /^[\w.-]+(?:\([\w-]+\))?[#>]/m, relevance: 3 },
    { scope: "section", match: /^(?:interface|router|line|vlan|policy-map|class-map|ip access-list|object-group|crypto map|vrf definition)\b.*$/m, relevance: 8 },
    { scope: "string", begin: /\b(?:description|remark|banner motd)\s+/, end: /$/, excludeBegin: true },
    { scope: "title", match: /\b(?:(?:Ten|Forty|Hundred|Twenty[Ff]ive)?Gig(?:abit)?Ethernet|FastEthernet|Ethernet|Port-channel|Vlan|Loopback|Tunnel|mgmt|lag|Te|Gi|Fa|Po|Eth)\s?\d+(?:\/\d+)*(?:\.\d+)?\b/ },
    DQ,
    IPV4,
    IPV6,
    MAC,
    NUM,
  ],
});

const junos: LanguageFn = () => ({
  name: "Junos",
  aliases: ["juniper"],
  contains: [
    { scope: "comment", begin: /#|\/\*/, end: /$|\*\//, relevance: 0 },
    { scope: "keyword", match: /^\s*(?:set|delete|edit|activate|deactivate|insert|rename|commit|show)\b/m, relevance: 3 },
    { scope: "punctuation", match: /[{};]/, relevance: 0 },
    DQ,
    IPV4,
    IPV6,
    NUM,
  ],
});

export const lowlight = createLowlight();
const register: Record<string, LanguageFn> = { fortios, cisco, junos, bash, powershell, python, json, yaml, xml, ini, sql, javascript, diff, plaintext };
lowlight.register(register);
lowlight.registerAlias({ bash: ["sh", "shell", "zsh"], powershell: ["ps1", "pwsh"], xml: ["html"], ini: ["toml", "conf"], javascript: ["js", "ts", "typescript"], python: ["py"] });

/** Voci del menu delle lingue, nell'ordine in cui compaiono. */
export const CODE_LANGUAGES: { id: string; label: string }[] = [
  { id: "", label: "Automatico" },
  { id: "fortios", label: "FortiOS (FortiGate)" },
  { id: "cisco", label: "Cisco IOS / NX-OS / ASA" },
  { id: "aruba", label: "Aruba AOS-CX / AOS-S" },
  { id: "junos", label: "Juniper Junos" },
  { id: "bash", label: "Bash / Shell" },
  { id: "powershell", label: "PowerShell" },
  { id: "python", label: "Python" },
  { id: "json", label: "JSON" },
  { id: "yaml", label: "YAML" },
  { id: "xml", label: "XML / HTML" },
  { id: "ini", label: "INI / conf" },
  { id: "sql", label: "SQL" },
  { id: "javascript", label: "JavaScript / TypeScript" },
  { id: "diff", label: "Diff" },
  { id: "plaintext", label: "Testo semplice" },
];

/** Indovina il linguaggio di una configurazione incollata (più affidabile dell'auto di highlight.js per la CLI). */
export function guessLanguage(text: string): string | null {
  const t = text.slice(0, 4000);
  if (/^\s*config\s+(?:system|firewall|router|vpn|user|log|switch-controller|wireless-controller)\b/m.test(t) || (/^\s*edit\s+/m.test(t) && /^\s*next\s*$/m.test(t))) return "fortios";
  if (/^\s*(?:set|delete)\s+(?:interfaces|protocols|security|system|routing-options|policy-options)\b/m.test(t)) return "junos";
  if (/^\s*(?:vsx|lag \d|interface 1\/1\/\d)/m.test(t)) return "aruba";
  if (/^\s*(?:interface\s+\S+|hostname\s+\S+|router\s+(?:ospf|bgp|eigrp)|ip access-list|switchport\b|!\s*$)/m.test(t)) return "cisco";
  if (/^\s*[{[]/.test(t)) {
    try {
      JSON.parse(t);
      return "json";
    } catch {
      /* non è JSON */
    }
  }
  if (/^\s*(?:Get|Set|New|Remove|Invoke)-\w+/m.test(t) || /\$\w+\s*=/.test(t)) return "powershell";
  if (/^\s*(?:def |import |from \S+ import|class \w+:)/m.test(t)) return "python";
  if (/^#!\/bin\/(?:ba)?sh|^\s*(?:sudo|apt|ssh|curl|grep|ip addr|ping)\s/m.test(t)) return "bash";
  if (/^\s*[\w-]+:\s/m.test(t) && /^\s*-\s/m.test(t)) return "yaml";
  return null;
}
