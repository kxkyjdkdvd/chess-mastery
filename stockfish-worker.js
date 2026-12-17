/* CHESS MASTERY engine worker.
   Stockfish.js 19.0.2 lite single-threaded, loaded from a public CDN.
   This build is small enough for a phone and does not require SharedArrayBuffer.
   Upstream source and GPL-3.0 license: https://github.com/nmrugg/stockfish.js
*/
"use strict";

const ENGINE_FILE = "stockfish-19-lite-single.js";
let loaded = false;
let lastError = null;

function loadFrom(base) {
  self.Module = self.Module || {};
  self.Module.locateFile = function (path) {
    return base + String(path).split("/").pop();
  };
  importScripts(base + ENGINE_FILE);
  loaded = true;
}

try {
  loadFrom("https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/");
} catch (firstError) {
  lastError = firstError;
  try {
    loadFrom("https://unpkg.com/stockfish@19.0.2/bin/");
  } catch (secondError) {
    lastError = secondError;
    self.postMessage("error Stockfish konnte nicht geladen werden: " + String(lastError));
  }
}
