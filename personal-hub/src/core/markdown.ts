/** Conversioni tra il documento a blocchi (JSON ProseMirror) e testo/Markdown. */

export interface PMNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: PMNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

const p = (text: string): PMNode => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });

/** Converte il testo semplice delle note della versione precedente in un documento a blocchi. */
export function textToDoc(text: string): PMNode {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const content: PMNode[] = [];
  let list: PMNode | null = null;
  const flush = () => {
    if (list) content.push(list);
    list = null;
  };
  for (const line of lines) {
    const task = /^\s*[-*]\s*\[( |x|X)\]\s+(.*)$/.exec(line) ?? /^\s*(TODO|FATTO):?\s+(.*)$/i.exec(line);
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (task) {
      const checked = task[1] === "x" || task[1] === "X" || task[1].toUpperCase() === "FATTO";
      if (!list || list.type !== "taskList") {
        flush();
        list = { type: "taskList", content: [] };
      }
      list.content!.push({ type: "taskItem", attrs: { checked }, content: [p(task[2])] });
    } else if (bullet) {
      if (!list || list.type !== "bulletList") {
        flush();
        list = { type: "bulletList", content: [] };
      }
      list.content!.push({ type: "listItem", content: [p(bullet[1])] });
    } else {
      flush();
      if (heading) content.push({ type: "heading", attrs: { level: heading[1].length }, content: heading[2] ? [{ type: "text", text: heading[2] }] : undefined });
      else content.push(p(line));
    }
  }
  flush();
  // rimuove paragrafi vuoti in coda
  while (content.length > 1 && content[content.length - 1].type === "paragraph" && !content[content.length - 1].content) content.pop();
  return { type: "doc", content: content.length ? content : [p("")] };
}

/** Testo semplice (per anteprima e ricerca). */
export function docToText(node: PMNode | undefined): string {
  if (!node) return "";
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  if (node.type === "image") return "";
  const inner = (node.content ?? []).map(docToText);
  const block = ["paragraph", "heading", "listItem", "taskItem", "codeBlock", "blockquote", "callout", "tableRow", "detailsSummary"].includes(node.type);
  return block ? inner.join("") + "\n" : inner.join(node.type === "tableCell" || node.type === "tableHeader" ? " " : "");
}

function inline(nodes: PMNode[] = []): string {
  return nodes
    .map((n) => {
      if (n.type === "hardBreak") return "  \n";
      if (n.type === "image") return `![](${String(n.attrs?.src ?? "")})`;
      let t = n.text ?? "";
      for (const m of n.marks ?? []) {
        if (m.type === "bold") t = `**${t}**`;
        else if (m.type === "italic") t = `*${t}*`;
        else if (m.type === "strike") t = `~~${t}~~`;
        else if (m.type === "code") t = `\`${t}\``;
        else if (m.type === "highlight") t = `==${t}==`;
        else if (m.type === "underline") t = `<u>${t}</u>`;
        else if (m.type === "superscript") t = `<sup>${t}</sup>`;
        else if (m.type === "subscript") t = `<sub>${t}</sub>`;
        else if (m.type === "link") t = `[${t}](${String(m.attrs?.href ?? "")})`;
      }
      return t;
    })
    .join("");
}

function blocks(nodes: PMNode[] = [], indent = ""): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    switch (n.type) {
      case "paragraph":
        out.push(indent + inline(n.content));
        break;
      case "heading":
        out.push("#".repeat(Number(n.attrs?.level ?? 1)) + " " + inline(n.content));
        break;
      case "bulletList":
      case "orderedList":
      case "taskList":
        (n.content ?? []).forEach((item, i) => {
          const marker = n.type === "orderedList" ? `${i + 1}.` : n.type === "taskList" ? `- [${item.attrs?.checked ? "x" : " "}]` : "-";
          const [first, ...rest] = item.content ?? [];
          out.push(`${indent}${marker} ${first ? inline(first.content) : ""}`);
          out.push(...blocks(rest, indent + "    ").filter((l) => l.trim()));
        });
        break;
      case "blockquote":
        out.push(...blocks(n.content).map((l) => `> ${l}`));
        break;
      case "callout": {
        const kind = ({ tip: "TIP", info: "NOTE", warning: "WARNING", danger: "CAUTION", success: "IMPORTANT" } as Record<string, string>)[String(n.attrs?.type ?? "tip")] ?? "TIP";
        out.push(`> [!${kind}]`, ...blocks(n.content).map((l) => `> ${l}`));
        break;
      }
      case "codeBlock":
        out.push("```" + String(n.attrs?.language ?? ""), (n.content ?? []).map((t) => t.text).join(""), "```");
        break;
      case "horizontalRule":
        out.push("---");
        break;
      case "image":
        out.push(`![](${String(n.attrs?.src ?? "")})`);
        break;
      case "details": {
        const summary = n.content?.find((c) => c.type === "detailsSummary");
        const body = n.content?.find((c) => c.type === "detailsContent");
        out.push(`**▸ ${inline(summary?.content)}**`, ...blocks(body?.content, indent + "  "));
        break;
      }
      case "table": {
        const rows = (n.content ?? []).map((r) => (r.content ?? []).map((c) => blocks(c.content).filter((l) => l.trim()).join(" ").replace(/\|/g, "\\|")));
        if (rows.length) {
          out.push(`| ${rows[0].join(" | ")} |`, `| ${rows[0].map(() => "---").join(" | ")} |`);
          rows.slice(1).forEach((r) => out.push(`| ${r.join(" | ")} |`));
        }
        break;
      }
      default:
        out.push(...blocks(n.content, indent));
    }
    if (!indent) out.push("");
  }
  return out;
}

export function docToMarkdown(doc: PMNode | undefined, title?: string): string {
  const body = blocks(doc?.content).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return (title ? `# ${title}\n\n` : "") + body + "\n";
}
