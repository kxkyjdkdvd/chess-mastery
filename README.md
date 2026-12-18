# CHESS MASTERY · V5 MASTER PATH

Meine persönliche Schach-Trainings-App mit adaptivem Trainingsplan, Denk-Coach vor jedem Zug, Stockfish-Sparring, Chess.com-Partieanalyse und Wiederholungen.

## Live-Version

https://kxkyjdkdvd.github.io/chess-mastery/

Die App wird über GitHub Pages veröffentlicht. Öffne sie über HTTPS und nicht als lokale `file://`-Datei.

## V5 Master Path

Der Master Path erstellt einen täglichen 25-Minuten-Trainingsplan aus persönlichen Fehlerstellungen, Taktiktraining, Denk-Coach-Sparring und Partieanalyse. Alle neuen Statistiken und Tagesziele werden additiv unter `data.v5` gespeichert; frühere Lernstände bleiben erhalten.

Im Engine-Sparring kann der Denk-Coach vor jedem eigenen Zug vier Prüfungen verlangen: gegnerische Drohung, forcing candidates, stärkste Antwort und Figuren-Sicherheit. Diese Routine lässt sich im Engine-Bereich umschalten.

## Stockfish

Die Engine verwendet Stockfish.js 19.0.2 als Lite-Single-Threaded-WebAssembly-Build. Der Engine-Worker lädt die passende WASM-Datei und das JavaScript von einem CDN; bei einem nicht erreichbaren Anbieter wird ein Ersatzanbieter versucht. Die erste Engine-Ladung braucht daher eine Internetverbindung. Danach kommuniziert die App über UCI mit dem Worker.

## Gespeicherte Daten

Der lokale Trainingsfortschritt wird in `localStorage` unter diesen Schlüsseln gespeichert:

- `chess-mastery-v1`
- `chess-mastery-settings-v2`

Änderungen an App-Dateien und am Service-Worker-Cache löschen diese Trainingsdaten nicht. Die App legt zusätzlich lokale Backups an, wenn die Kontosynchronisierung verwendet wird.

## Dateien

- `index.html` – App-Oberfläche, Schachlogik, Training, Analyse und Kontosynchronisierung
- `stockfish-worker.js` – lädt und initialisiert Stockfish im separaten Worker
- `sw.js` – PWA-Updates und Offline-App-Shell
- `manifest.webmanifest` – Installations- und Anzeigeeinstellungen
- `icon.svg` – App-Symbol
- `supabase/schema.sql` – Tabelle und Row-Level-Security-Regeln für Kontosynchronisierung

## Technischer Hinweis

Stockfish ist Open-Source-Software unter GPL-3.0. Die in der App verwendeten Stockfish.js-Builds stammen aus dem npm-Paket `stockfish@19.0.2`.
