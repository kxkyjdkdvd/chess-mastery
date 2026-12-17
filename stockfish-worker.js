/* CHESS MASTERY Stockfish browser worker – release 4.5.3.
   Downloads the matching single-threaded WASM build, then loads its official
   browser engine script. "sf-ready" is sent only after Emscripten has finished
   initializing WebAssembly, so the page cannot send UCI commands too early.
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

let readySent = false;
function signalEngineReady() {
  if (readySent) return;
  readySent = true;
  sendStatus("Stockfish-WebAssembly ist vollständig initialisiert.");
  self.postMessage("sf-ready");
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

      const response = await fetch(base + WASM_FILE, {
        mode: "cors",
        credentials: "omit",
        cache: "default"
      });
      if (!response.ok) {
        throw new Error("WASM HTTP " + response.status);
      }

      const wasmBinary = await response.arrayBuffer();
      if (wasmBinary.byteLength < 1000000) {
        throw new Error("WASM-Datei unvollständig (" + wasmBinary.byteLength + " Bytes)");
      }

      self.Module = {
        wasmBinary,
        locateFile(path) {
          return base + String(path).split("/").pop();
        },
        onRuntimeInitialized: signalEngineReady,
        onAbort(reason) {
          self.postMessage("error Stockfish-WASM abgebrochen: " + String(reason || "unbekannter Grund"));
        }
      };

      sendStatus("WASM geladen (" + Math.round(wasmBinary.byteLength / 1024) + " KB). Lade Engine-Skript …");
      importScripts(base + ENGINE_FILE);
      // Do not announce readiness here: importScripts() only confirms that the
      // JavaScript file was evaluated. The WASM runtime signals sf-ready above.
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
