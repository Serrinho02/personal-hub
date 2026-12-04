import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  // il lettore dei .msg usa iconv-lite, che nel browser non funziona: lo sostituisce un adattatore
  resolve: { alias: { "iconv-lite": fileURLToPath(new URL("./src/lib/shims/iconv-lite.ts", import.meta.url)) } },
  // percorsi relativi: la stessa build funziona nell'app e in una pagina di anteprima ospitata
  base: "./",
  build: {
    target: "es2022",
    sourcemap: false,
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
} as any);
