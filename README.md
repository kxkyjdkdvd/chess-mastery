# CHESS MASTERY · V5 MASTER PATH

Meine persönliche Schach-Trainings-App mit adaptivem Trainingsplan, Denk-Coach vor jedem Zug, Stockfish-Sparring, Chess.com-Partieanalyse und Wiederholungen.

## Live-Version

https://kxkyjdkdvd.github.io/chess-mastery/

Die App wird über GitHub Pages veröffentlicht. Öffne sie über HTTPS und nicht als lokale `file://`-Datei.

## V5 Master Path

Der Master Path erstellt einen täglichen 25-Minuten-Trainingsplan aus persönlichen Fehlerstellungen, Taktiktraining, Denk-Coach-Sparring und Partieanalyse. Zusätzlich führt ein Vier-Wochen-Zyklus durch Figurensicherheit, Taktik und Berechnung, Eröffnungs-/Mittelspielpläne sowie Endspiele und Partiereviews. Nach sechs ausreichend analysierten Partien wird ein Vergleich der jüngsten drei mit den vorherigen drei Partien angezeigt; dies ist eine Stockfish-Schätzung und ausdrücklich keine Elo-Angabe. Alle neuen Statistiken und Tagesziele werden additiv unter `data.v5` gespeichert; frühere Lernstände bleiben erhalten.



Die Trainingsstruktur ist an überprüfbarer Forschung orientiert: Eine Längsschnittanalyse von 44.213 Chess.com-Spielern (2026) fand einen Zusammenhang zwischen Reviews/Lektionen/Puzzles und höherer Lern-Effizienz als reinem Spielen; eine Meta-Analyse aus 53 Klassenraumstudien (2026) untersuchte Abruftraining, verteilte Wiederholung und Interleaving; eine Schachstudie (2023) untersuchte ganzheitliche Stellungsbewertung bei 63 Spielern. Die App weist die Originalstudien im Master Path aus und macht klar, dass diese Ergebnisse keinen bestimmten Elo-Zuwachs versprechen.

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


## Release 5.2.2 – Chess.com-Sync and mobile navigation hardening
- Completed games are included in the archive de-duplication check, preventing older/incomplete sync records from re-importing the same games.
- Personal error positions are de-duplicated by game ID and position index.
- Archive scanning can now be paused even while a monthly archive is being fetched; the cursor is preserved for the next continuation.
- The mobile navigation uses scrollable, larger touch targets instead of squeezing all nine tabs into one row.
- Page-render exceptions are shown in the app rather than leaving an active navigation tab with blank content.


## Release 5.2.2 – Legacy cloud profile migration
- Added an idempotent V5 data migration that runs after local and Supabase profile loads as well as when Master Path data is accessed.
- Old accounts receive only missing V5 defaults; existing training counters, daily progress, V1–V4 data and Chess.com analyses are preserved.
- The smoke test explicitly simulates a legacy cloud profile without V5 and checks that old game data and existing counters survive migration.


## Release 5.2.2 – Personal-training move recognition
- Personal training now compares the played move with the stored candidate using normalized SAN as well as UCI.
- This fixes legacy records where the displayed Stockfish candidate (for example Qe3#) and its stored UCI do not match, preventing a correct checkmate from being scored as incorrect.
- Browser smoke test includes a legal Qe3# regression position and deliberately inconsistent legacy UCI metadata.


## Release 5.2.3 – Live move suggestions during engine sparring
- During a Stockfish game, the three strongest candidate moves for the player's current turn are calculated automatically and shown directly below the move list.
- Each candidate includes a short continuation so the player can compare the ideas without leaving the board.
- Suggestions refresh after every Stockfish reply and after undoing a move. The in-game buttons that previously switched to the separate analysis page have been removed.
- Browser smoke tests verify the initial suggestions, refreshed suggestions after the engine reply, and the absence of an in-game navigation button to the analysis page.


## Release 5.3.0 – Board interaction and visual improvements
- Reworked promotion selection so it is anchored inside the board card and accessible on small screens and in fullscreen; regression coverage includes White d7-d8=Q, Black d2-d1=Q, and a standard training board.
- Added pointer-based drag-and-drop for mouse and touch, while preserving tap-to-select and tap-to-move.
- The side-to-move king is highlighted red while in check; checkmate produces a short animated result overlay identifying the winner.
- Added a fullscreen board mode that keeps the Stockfish best-move panel below the board and offers a fixed-overlay fallback where native fullscreen is unavailable.
- Added two solid, filled piece styles (Voll gefüllt and Kontrast) alongside the existing classic, modern, wood and minimal sets.


## Release 5.3.1 – Chess.com-style piece movement
- Replaced the previous one-frame position offset with a cloned piece-flight animation using measured source and destination geometry.
- Dragging now displays a live piece attached to the pointer/finger and animates the landing before committing the move.
- The same flight animation runs for tap-to-move, Stockfish replies, and other board modes.
- Motion settings are migrated to a visible minimum of 80 ms, so a saved instant/zero setting cannot silently disable movement animations; the existing upper limit remains one second.
- Browser tests now assert actual Web Animations for a normal training move, a drag landing, and the Stockfish reply.


## Release 5.3.2 – Focused fullscreen board
- The move history is hidden while the board is in fullscreen, giving the board more visual focus.
- Leaving fullscreen restores the same move history; the live Stockfish best-move panel remains visible below the board.
- Regression coverage checks the history before, during and after fullscreen.
- Existing Chess.com-style piece-flight animation remains active for tap moves, drag-and-drop and Stockfish replies.


## Release 5.4.0 – Chess-style board, promotion and adaptive quick training
- Added original, self-contained Staunton-style vector artwork for king, queen, rook, bishop, knight and pawn as the default piece set.
- Legal destination dots and capture rings now appear immediately when a piece is picked up for dragging, not only after tap selection.
- Drag target detection uses both browser hit-testing and measured square geometry.
- Promotion uses a centered mobile-friendly chooser with a dim backdrop and all four piece choices. Engine promotion is committed immediately even when the pre-move thinking coach is enabled.
- Added a one-tap five-minute Smart Training entry on the dashboard and Master Path. Due positions from the user's own analyzed Chess.com games are prioritized; without personal positions, the session loads the Lichess daily puzzle and has offline puzzles as fallback.
- Personal error feedback ends with a concise, position-aware takeaway while preserving the existing spaced review schedule.
