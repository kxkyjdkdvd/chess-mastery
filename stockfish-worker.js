/* CHESS MASTERY Stockfish worker.
   Stockfish.js 19.0.2 lite single-threaded build.
   Preloads and validates WASM, then tries a second CDN if needed.
   UCI messages arriving during the initial download are buffered and replayed.
*/
"use strict";

const ENGINE_FILE = "stockfish-19-lite-single.js";
const WASM_FILE = "stockfish-19-lite-single.wasm";
const BASES = [
  "https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/",
  "https://unpkg.com/stockfish@19.0.2/bin/"
];

let engineLoaded = false;
let engineHandler = null;
const pendingCommands = [];

self.addEventListener("message", (event) => {
  if (engineLoaded) return;
  pendingCommands.push(event.data);
  event.stopImmediatePropagation();
});

async function loadStockfish() {
  const failures = [];
  for (const base of BASES) {
    try {
      self.postMessage("info string Lade Stockfish von " + new URL(base).hostname);
      const response = await fetch(base + WASM_FILE, { mode: "cors", cache: "force-cache" });
      if (!response.ok) throw new Error("WASM HTTP " + response.status);
      const wasmBinary = await response.arrayBuffer();
      if (!wasmBinary.byteLength) throw new Error("Leere WASM-Datei");
      await WebAssembly.compile(wasmBinary.slice(0));

      self.Module = self.Module || {};
      self.Module.wasmBinary = wasmBinary;
      self.Module.locateFile = (path) => base + String(path).split("/").pop();

      importScripts(base + ENGINE_FILE);
      if (typeof self.onmessage !== "function") {
        throw new Error("Stockfish hat keinen UCI-Nachrichtenhandler registriert");
      }
      engineHandler = self.onmessage;
      self.onmessage = (event) => engineHandler.call(self, event);
      engineLoaded = true;

      self.postMessage("info string Stockfish 19.0.2 geladen");
      for (const command of pendingCommands.splice(0)) {
        engineHandler.call(self, { data: command });
      }
      return;
    } catch (error) {
      failures.push(new URL(base).hostname + ": " + String(error && error.message || error));
    }
  }
  self.postMessage("error Stockfish konnte nicht geladen werden. " + failures.join(" | "));
}

loadStockfish().catch(error => {
  self.postMessage("error Stockfish-Initialisierung fehlgeschlagen: " + String(error && error.message || error));
});
