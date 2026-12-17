/* CHESS MASTERY Stockfish worker.
   Stockfish.js 19.0.2 lite single-threaded build.
   Preloads and validates the WASM binary, then tries a second CDN if needed.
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
      self.postMessage("info string Lade Stockfish von " + new URL(base).hostname);
      const wasmResponse = await fetch(base + WASM_FILE, { mode: "cors", cache: "force-cache" });
      if (!wasmResponse.ok) throw new Error("WASM HTTP " + wasmResponse.status);
      const wasmBinary = await wasmResponse.arrayBuffer();
      if (!wasmBinary.byteLength) throw new Error("Leere WASM-Datei");
      await WebAssembly.compile(wasmBinary.slice(0));

      self.Module = self.Module || {};
      self.Module.wasmBinary = wasmBinary;
      self.Module.locateFile = function (path) {
        return base + String(path).split("/").pop();
      };

      importScripts(base + ENGINE_FILE);
      self.postMessage("info string Stockfish 19.0.2 geladen");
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
