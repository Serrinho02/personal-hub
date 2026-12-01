import { createRoot } from "react-dom/client";
import { MainApp } from "./App";
import { SecretLayer } from "./components/SecretLayer";
import { initBackend } from "./lib/backend";
import "./styles.css";
import { CaptureApp } from "./windows/Capture";
import { NotepadApp } from "./windows/Notepad";
import { WidgetApp } from "./windows/Widget";

// Disattiva il menu contestuale del browser (resta su campi di testo)
window.addEventListener("contextmenu", (e) => {
  const t = e.target as HTMLElement;
  if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.closest(".selectable"))) e.preventDefault();
});

initBackend().then((b) => {
  const label = b.label;
  const root = createRoot(document.getElementById("root")!);
  if (label === "widget") root.render(<WidgetApp />);
  else if (label === "capture") root.render(<CaptureApp />);
  else if (label === "notepad") root.render(<NotepadApp />);
  else
    root.render(
      <>
        <MainApp />
        <SecretLayer />
      </>,
    );
});
