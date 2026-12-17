/* CHESS MASTERY Stockfish browser worker.
   Thin same-origin wrapper around the upstream Stockfish.js worker build.
   The engine script loads its matching WASM file through Module.locateFile.
*/
"use strict";

const STOCKFISH_BASES = [
  "https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/",
  "https://unpkg.com/stockfish@19.0.2/bin/"
];

let selectedBase = STOCKFISH_BASES[0];
let initialized = false;

function setupModule(base) {
  selectedBase = base;
  // Emscripten reads the global Module object before loading its WASM file.
  self.Module = {
    locateFile(path) {
      return selectedBase + String(path).split("/").pop();
    },
    onRuntimeInitialized() {
      initialized = true;
      self.postMessage("sf-ready");
    },
    onAbort(reason) {
      self.postMessage("error Stockfish WASM-Initialisierung fehlgeschlagen: " + String(reason || "unbekannter Fehler"));
    }
  };
}

self.addEventListener("error", event => {
  self.postMessage("error Stockfish-Workerfehler: " + String(event.message || "unbekannter Fehler"));
});

function loadEngine() {
  const failures = [];
  for (const base of STOCKFISH_BASES) {
    try {
      setupModule(base);
      importScripts(base + "stockfish-19-lite-single.js");
      self.postMessage("info string Stockfish-Skript geladen; WASM wird initialisiert");
      return;
    } catch (error) {
      failures.push(new URL(base).hostname + ": " + String(error && error.message || error));
    }
  }
  self.postMessage("error Stockfish-Skript konnte von keinem CDN geladen werden. " + failures.join(" | "));
}

loadEngine();
