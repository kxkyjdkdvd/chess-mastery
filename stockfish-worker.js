/* CHESS MASTERY Stockfish browser worker – release 4.5.4.
   Stockfish.js uses the worker URL fragment to find its matching WASM file.
   The app supplies that URL in the fragment; the engine's own worker glue then
   loads and initializes the official UCI engine. No second, relative WASM fetch.
*/
"use strict";

const STOCKFISH_BASES = [
  "https://unpkg.com/stockfish@19.0.2/bin/",
  "https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/"
];
const ENGINE_FILE = "stockfish-19-lite-single.js";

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

function loadEngine() {
  const encodedWasmUrl = self.location.hash.slice(1).split(",")[0] || "";
  let wasmUrl = "";
  try {
    wasmUrl = decodeURIComponent(encodedWasmUrl);
  } catch (error) {
    self.postMessage("error Die WASM-Adresse in der Worker-URL ist ungültig.");
    return;
  }
  if (!/^https:\/\/[^\s]+\.wasm(?:[?#].*)?$/.test(wasmUrl)) {
    self.postMessage("error Die Stockfish-WASM-Adresse fehlt oder ist ungültig.");
    return;
  }

  const failures = [];
  for (let index = 0; index < STOCKFISH_BASES.length; index++) {
    const base = STOCKFISH_BASES[index];
    const host = new URL(base).hostname;
    try {
      sendStatus("Lade Stockfish-Skript von " + host + " …");
      // The imported Stockfish worker reads self.location.hash to resolve WASM.
      // Keep that URL fragment on the outer worker URL.
      importScripts(base + ENGINE_FILE);
      sendStatus("Stockfish-Skript geladen; UCI-Initialisierung läuft …");
      self.postMessage("sf-ready");
      return;
    } catch (error) {
      const message = String(error && error.message || error);
      failures.push(host + ": " + message);
      sendStatus(host + " nicht verfügbar; versuche den Ersatzanbieter …");
    }
  }

  self.postMessage("error Stockfish-Skript konnte von keinem Anbieter geladen werden. " + failures.join(" | "));
}

loadEngine();
