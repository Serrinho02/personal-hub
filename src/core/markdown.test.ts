import { describe, expect, it } from "vitest";
import { docToMarkdown, docToText, textToDoc } from "./markdown";

describe("markdown", () => {
  it("converte le note testuali in blocchi", () => {
    const doc = textToDoc("# Decisioni\n- cutover di notte\n- [ ] chiedere accesso\nTesto");
    expect(doc.content!.map((n) => n.type)).toEqual(["heading", "bulletList", "taskList", "paragraph"]);
  });
  it("esporta in Markdown", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Piano" }] },
        { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [{ type: "paragraph", content: [{ type: "text", text: "Backup", marks: [{ type: "bold" }] }] }] }] },
        { type: "image", attrs: { src: "attachments/n1/schema.png" } },
        { type: "table", content: [{ type: "tableRow", content: [{ type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "A" }] }] }] }, { type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "1" }] }] }] }] },
      ],
    };
    const md = docToMarkdown(doc, "Titolo");
    expect(md).toContain("# Titolo");
    expect(md).toContain("## Piano");
    expect(md).toContain("- [x] **Backup**");
    expect(md).toContain("![](attachments/n1/schema.png)");
    expect(md).toContain("| A |\n| --- |\n| 1 |");
    expect(docToText(doc)).toContain("Backup");
  });
});
