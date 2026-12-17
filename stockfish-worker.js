/* CHESS MASTERY Stockfish browser worker.
   Stockfish.js 19.0.2 lite single-threaded build.
   Uses the upstream documented worker protocol and the matching WASM file.
*/
"use strict";

const ENGINE_FILE = "stockfish-19-lite-single.js";
const WASM_FILE = "stockfish-19-lite-single.wasm";
const BASES = [
  "https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/",
  "https://unpkg.com/stockfish@19.0.2/bin/"
];

async function loadStockfish() {
  const failures = [];
  for (const base of BASES) {
    try {
      const wasmUrl = base + WASM_FILE;
      self.postMessage("info string Prüfe Stockfish-Datei bei " + new URL(base).hostname);
      const response = await fetch(wasmUrl, { mode: "cors", cache: "force-cache" });
      if (!response.ok) throw new Error("WASM HTTP " + response.status);
      const binary = await response.arrayBuffer();
      if (binary.byteLength < 1000000) throw new Error("WASM-Datei ist unerwartet klein");
      await WebAssembly.compile(binary);

      // Set locateFile before importing the engine. Stockfish itself loads the
      // matching WASM binary and owns the worker's UCI message handler.
      self.Module = self.Module || {};
      self.Module.locateFile = (path) => base + String(path).split("/").pop();
      self.Module.onAbort = (reason) => {
        self.postMessage("error Stockfish konnte WASM nicht initialisieren: " + String(reason || "unbekannter Fehler"));
      };

      importScripts(base + ENGINE_FILE);
      self.postMessage("info string Stockfish-Skript geladen; UCI-Initialisierung läuft");
      return;
    } catch (error) {
      failures.push(new URL(base).hostname + ": " + String(error && error.message || error));
    }
  }
  self.postMessage("error Stockfish konnte nicht geladen werden. " + failures.join(" | "));
}

self.addEventListener("error", (event) => {
  self.postMessage("error Stockfish-Workerfehler: " + String(event.message || "unbekannter Fehler"));
});

loadStockfish().catch(error => {
  self.postMessage("error Stockfish-Initialisierung fehlgeschlagen: " + String(error && error.message || error));
});
