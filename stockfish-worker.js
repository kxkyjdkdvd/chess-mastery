/* CHESS MASTERY Stockfish browser worker – release 4.5.0.
   The upstream Stockfish.js browser build is loaded in this same-origin worker.
   Its matching WASM is downloaded first and supplied to Emscripten.
*/
"use strict";

const STOCKFISH_BASES = [
  "https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/",
  "https://unpkg.com/stockfish@19.0.2/bin/"
];
const ENGINE_FILE = "stockfish-19-lite-single.js";
const WASM_FILE = "stockfish-19-lite-single.wasm";

function sendStatus(message) {
  self.postMessage("status " + message);
}

self.addEventListener("error", event => {
  self.postMessage("error Stockfish-Workerfehler: " + String(event.message || "unbekannter Fehler"));
});

self.addEventListener("unhandledrejection", event => {
  const reason = event && event.reason;
  self.postMessage("error Stockfish-Ladefehler: " + String(reason && reason.message || reason || "unbekannter Fehler"));
});

async function loadEngine() {
  const failures = [];
  for (let index = 0; index < STOCKFISH_BASES.length; index++) {
    const base = STOCKFISH_BASES[index];
    const host = new URL(base).hostname;
    try {
      sendStatus("Prüfe Anbieter " + (index + 1) + "/" + STOCKFISH_BASES.length + ": " + host);
      const response = await fetch(base + WASM_FILE, { mode: "cors", cache: "default" });
      if (!response.ok) {
        throw new Error("WASM HTTP " + response.status);
      }
      const wasmBinary = await response.arrayBuffer();
      if (wasmBinary.byteLength < 1000000) {
        throw new Error("WASM-Datei unvollständig (" + wasmBinary.byteLength + " Bytes)");
      }
      self.Module = {
        wasmBinary: wasmBinary,
        locateFile: function(path) {
          return base + String(path).split("/").pop();
        },
        onAbort: function(reason) {
          self.postMessage("error Stockfish-WASM abgebrochen: " + String(reason || "unbekannter Grund"));
        }
      };
      sendStatus("WASM geladen (" + Math.round(wasmBinary.byteLength / 1024) + " KB). Lade Engine-Skript …");
      importScripts(base + ENGINE_FILE);
      self.postMessage("sf-loaded");
      return;
    } catch (error) {
      const message = String(error && error.message || error);
      failures.push(host + ": " + message);
      sendStatus(host + " nicht verfügbar; versuche den Ersatzanbieter …");
    }
  }
  self.postMessage("error Stockfish konnte von keinem Anbieter geladen werden. " + failures.join(" | "));
}

loadEngine().catch(error => {
  self.postMessage("error Unerwarteter Startfehler: " + String(error && error.message || error));
});
