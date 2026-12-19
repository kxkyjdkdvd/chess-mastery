import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";

const root = process.cwd();
const [htmlSource, workerSource, swSource, manifestSource, iconSource, schemaSource] = await Promise.all([
  readFile(resolve(root, "index.html"), "utf8"),
  readFile(resolve(root, "stockfish-worker.js"), "utf8"),
  readFile(resolve(root, "sw.js"), "utf8"),
  readFile(resolve(root, "manifest.webmanifest"), "utf8"),
  readFile(resolve(root, "icon.svg"), "utf8"),
  readFile(resolve(root, "supabase/schema.sql"), "utf8")
]);
const { Script } = await import("node:vm");
const manifest = JSON.parse(manifestSource);
const release = htmlSource.match(/const CHESS_MASTERY_RELEASE = ["']([^"']+)["']/)?.[1];
if (!release) throw new Error("App release constant is missing.");
if (!htmlSource.includes("./stockfish-worker.js?v=" + release + "#")) throw new Error("App worker URL is not versioned or has no WASM URL fragment.");
if (!workerSource.includes("stockfish-19-lite-single.js")) throw new Error("The Stockfish single-threaded engine script is not configured.");
if (!workerSource.includes("stockfish@19.0.2")) throw new Error("The Stockfish package version is not pinned.");
if (!swSource.includes("chess-mastery-shell-" + release)) throw new Error("Service-worker cache release does not match the app.");
if (manifest.name !== "CHESS MASTERY") throw new Error("PWA manifest is invalid.");
if (!iconSource.trimStart().startsWith("<svg") || !iconSource.trimEnd().endsWith("</svg>")) throw new Error("App icon is not a complete SVG document.");
if (!schemaSource.includes("enable row level security") || !schemaSource.includes("auth.uid()")) throw new Error("Supabase RLS safeguards are missing.");
new Script(workerSource, { filename: "stockfish-worker.js" });
new Script(swSource, { filename: "sw.js" });
const scriptTagStart = htmlSource.indexOf("<script");
const scriptTagEnd = htmlSource.indexOf(">", scriptTagStart);
const scriptEnd = htmlSource.indexOf("</script>", scriptTagEnd);
if (scriptTagStart < 0 || scriptTagEnd < 0 || scriptEnd < 0) throw new Error("The app's inline JavaScript block is missing or incomplete.");
new Script(htmlSource.slice(scriptTagEnd + 1, scriptEnd), { filename: "index.html inline script" });
console.log("Static file checks passed for app HTML/JS, V5 legacy-profile migration, Stockfish worker, service worker, manifest, icon, and Supabase RLS.");
const port = 4173;
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml"
};

const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url || "/", "http://127.0.0.1").pathname;
    const relativePath = pathname === "/" ? "index.html" : decodeURIComponent(pathname.slice(1));
    const filePath = resolve(root, relativePath);
    if (filePath !== root && !filePath.startsWith(root + sep)) {
      response.writeHead(403).end("Forbidden");
      return;
    }
    const body = await readFile(filePath);
    response.writeHead(200, {
      "Content-Type": mimeTypes[extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    response.end(body);
  } catch {
    response.writeHead(404).end("Not found");
  }
});

await new Promise((resolveListen, rejectListen) => {
  server.once("error", rejectListen);
  server.listen(port, "127.0.0.1", resolveListen);
});

let browser;
try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));

  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  const appCheck = await page.evaluate(() => ({
    title: document.title,
    release: document.getElementById("cmVersionLabel")?.textContent || "",
    bodyTextLength: document.body.innerText.trim().length
  }));
  if (!appCheck.title || appCheck.bodyTextLength < 20) {
    throw new Error("The app page did not render correctly: " + JSON.stringify(appCheck));
  }
  if (appCheck.release !== release) {
    throw new Error("Visible app version does not match release " + release + ": " + JSON.stringify(appCheck));
  }
  const mateCandidateMatch = await page.evaluate(() => {
    const position = parseFen("8/8/8/2K1k3/8/8/3Q4/5R2 w - - 0 1");
    const mate = legal(position).find(move => uci(move) === "d2e3");
    const alternateLegalMove = legal(position).find(move => uci(move) === "d2d3");
    return {
      san: mate ? san(position, mate) : null,
      recognizedDespiteStaleUci: !!mate && cmPersonalMoveMatchesCandidate(position, mate, { bestMove: "Qe3#", bestMoveUci: alternateLegalMove ? uci(alternateLegalMove) : "a1a2" })
    };
  });
  if (mateCandidateMatch.san !== "Qe3#" || !mateCandidateMatch.recognizedDespiteStaleUci) {
    throw new Error("Personal training incorrectly rejected the matching mating move: " + JSON.stringify(mateCandidateMatch));
  }
  const legacyMigration = await page.evaluate(() => {
    const legacy = { v4: { chessCom: { games: [{ id: "preserve-me" }] } } };
    const migrated = cmEnsureV5Data(legacy);
    return {
      hasDaily: !!migrated.v5 && !!migrated.v5.daily && typeof migrated.v5.daily === "object",
      coachDefault: migrated.v5.coachMode === true,
      legacyGamesPreserved: migrated.v4.chessCom.games[0].id === "preserve-me",
      existingCounterPreserved: cmEnsureV5Data({ v5: { coachMoves: 17 } }).v5.coachMoves === 17
    };
  });
  if (!legacyMigration.hasDaily || !legacyMigration.coachDefault || !legacyMigration.legacyGamesPreserved || !legacyMigration.existingCounterPreserved) {
    throw new Error("V5 legacy-profile migration failed: " + JSON.stringify(legacyMigration));
  }
  console.log("Personal training mate recognition passed: Qe3# is accepted from SAN even when a legacy UCI field is inconsistent.");
  if (pageErrors.length) {
    throw new Error("Uncaught app runtime errors: " + pageErrors.join(" | "));
  }

  const result = await page.evaluate((release) => new Promise((resolveResult, rejectResult) => {
    const worker = new Worker("./stockfish-worker.js?v=" + release + "#" + encodeURIComponent("https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-lite-single.wasm"));
    const messages = [];
    let phase = "loading";
    let finished = false;

    const finish = (error, value) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      worker.terminate();
      if (error) rejectResult(error);
      else resolveResult(value);
    };

    const timer = setTimeout(() => {
      finish(new Error("Timeout in phase: " + phase + ". Last messages: " + messages.slice(-12).join(" | ")));
    }, 90000);

    worker.addEventListener("message", event => {
      const line = String(event.data || "");
      messages.push(line);

      if (line.startsWith("error ")) {
        finish(new Error(line + " | Phase: " + phase + " | Last messages: " + messages.slice(-20).join(" || ")));
        return;
      }

      if (line === "sf-ready") {
        phase = "uci";
        worker.postMessage("uci");
        return;
      }

      if (line === "uciok") {
        phase = "ready";
        worker.postMessage("isready");
        return;
      }

      if (line === "readyok") {
        phase = "search";
        worker.postMessage("position startpos");
        worker.postMessage("go depth 8");
        return;
      }

      if (line.startsWith("bestmove ")) {
        phase = "done";
        const move = line.split(/\s+/)[1] || "";
        if (!/^(?:[a-h][1-8]){2}[qrbn]?$/.test(move)) {
          finish(new Error("Stockfish returned an invalid bestmove: " + line));
          return;
        }
        finish(null, {
          ready: true,
          uciHandshake: true,
          bestmove: move,
          output: messages.filter(x => x.startsWith("info ") || x.startsWith("bestmove ")).slice(-8)
        });
      }
    });

    worker.addEventListener("error", event => {
      finish(new Error("Worker error: " + (event.message || "unknown error")));
    });
  }), release);

  if (!result.ready || !result.uciHandshake || !result.bestmove) {
    throw new Error("Stockfish smoke test did not complete: " + JSON.stringify(result));
  }

  console.log("Stockfish browser smoke test passed:");
  console.log(JSON.stringify(result, null, 2));

  // Exercise the real app integration, not only the standalone worker.
  await page.locator('[data-page="analysis"]').first().click();
  await page.locator('[data-action="analysis-run"]').click();
  await page.waitForFunction(() => {
    const status = document.getElementById("analysisStatus")?.textContent || "";
    const evaluation = document.getElementById("analysisEval")?.textContent || "—";
    return status === "Analyse abgeschlossen." && evaluation !== "—";
  }, undefined, { timeout: 90000 });
  console.log("App analysis integration passed: visible evaluation and completed status.");

  await page.locator('[data-page="games"]').first().click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.mobile-nav [data-page="mastery"]').click();
  await page.waitForSelector(".v5-hero");
  if (!(await page.locator(".v5-hero").isVisible())) throw new Error("Tapping Master on the mobile navigation did not display the Master Path.");
  const masterHitTarget = await page.locator('.mobile-nav [data-page="mastery"]').boundingBox();
  if (!masterHitTarget || masterHitTarget.width < 60) throw new Error("Master Path mobile navigation hit target is too narrow: " + JSON.stringify(masterHitTarget));
  await page.waitForSelector(".v5-task");
  const masteryTasks = await page.locator(".v5-task").count();
  if (masteryTasks !== 4) throw new Error("Master Path should render four daily training tasks, got " + masteryTasks);
  const studyLinks = await page.locator(".v5-study-list a").count();
  if (studyLinks < 3) throw new Error("Master Path research references are missing.");
  const weekText = await page.locator(".v5-week-focus").first().textContent();
  if (!weekText?.includes("Fokus")) throw new Error("Four-week curriculum focus did not render.");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.mobile-nav [data-page="mastery"]').click();
  const mobileLayout = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
    weekFocusBorder: getComputedStyle(document.querySelector(".v5-week-focus")).borderLeftWidth
  }));
  if (mobileLayout.width > mobileLayout.viewport + 1) throw new Error("Master Path has horizontal overflow on mobile: " + JSON.stringify(mobileLayout));
  if (mobileLayout.weekFocusBorder === "0px") throw new Error("Four-week focus styling is not applied on mobile.");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('[data-action="mastery-task"][data-task="sparring"]').click();
  await page.waitForSelector('[data-action="engine-coach-toggle"]');
  const coachToggleText = await page.locator('[data-action="engine-coach-toggle"]').textContent();
  if (!coachToggleText?.includes("AN")) throw new Error("Master Path did not enable the sparring thinking coach.");
  console.log("Master Path integration passed: mobile navigation, visible content, daily tasks, curriculum, research references and coach launch.");

  await page.locator('[data-page="engine"]').first().click();
  await page.locator('#engineColor').selectOption("1");
  await page.locator('[data-action="engine-start"]').click();
  await page.waitForSelector('#engineBestMoves [data-engine-hints-ready="true"]', { timeout: 90000 });
  const openingHintCount = await page.locator('#engineBestMoves .engine-hint-row').count();
  if (openingHintCount < 2) throw new Error("The engine game did not show multiple best moves under the board.");
  if (await page.locator('[data-action="engine-analyze"]').count()) throw new Error("The engine board still has a button that navigates away to analysis.");
  console.log("Live engine hints passed: the three best opening moves are shown under the board without opening the analysis page.");

  // An invalid destination must clear the selected piece and all legal-move markers.
  await page.locator('[data-square="100"]').click(); // e2
  const legalTargets = await page.locator(".square.target, .square.capture-target").count();
  if (legalTargets < 1) throw new Error("Selecting e2 did not show legal destination markers.");
  await page.locator('[data-square="80"]').click(); // a3 is not a legal e2 destination
  const staleMarkers = await page.locator(".square.selected, .square.target, .square.capture-target").count();
  if (staleMarkers !== 0) throw new Error("Invalid board tap did not clear the selected piece and markers.");

  await page.locator('[data-square="100"]').click(); // e2
  await page.locator('[data-square="68"]').click(); // e4
  await page.waitForSelector(".engine-think-card");
  const confirmButton = page.locator('[data-action="engine-coach-confirm"]');
  if (await confirmButton.isEnabled()) throw new Error("Coach confirm should stay disabled until all four thinking checks are completed.");
  const checkKeys = ["threat", "forcing", "reply", "safety"];
  for (const key of checkKeys) {
    await page.locator('[data-action="engine-coach-check"][data-check="' + key + '"]').click();
  }
  if (!(await confirmButton.isEnabled())) throw new Error("Coach confirm did not enable after completing all four checks.");
  await confirmButton.click();
  const trackedCoachMoves = await page.evaluate(() => JSON.parse(localStorage.getItem("chess-mastery-v1") || "{}").v5?.coachMoves || 0);
  if (trackedCoachMoves !== 1) throw new Error("The confirmed coach move was not saved to the mastery progress.");
  await page.waitForSelector('#engineBestMoves [data-engine-hints-ready="true"]', { timeout: 90000 });
  const replyHintCount = await page.locator('#engineBestMoves .engine-hint-row').count();
  if (replyHintCount < 2) throw new Error("The engine did not refresh the best-move suggestions after its reply.");
  console.log("App engine sparring integration passed: Stockfish replied to e2-e4 and refreshed the best moves inline.");

  // Replay arrows must show historical positions without changing the live game.
  const liveFen = await page.locator(".chessboard").getAttribute("data-board-position");
  await page.locator('[data-action="engine-replay-back"]').click();
  const previousLabel = await page.locator("#engineReplayPosition").textContent();
  const previousFen = await page.locator(".chessboard").getAttribute("data-board-position");
  if (!previousLabel?.includes("1 / 2")) throw new Error("Replay back did not move to ply 1 of 2: " + previousLabel);
  if (!previousFen?.includes("4P3")) throw new Error("Replay back did not show the position after e2-e4: " + previousFen);
  await page.locator('[data-action="engine-replay-forward"]').click();
  const latestLabel = await page.locator("#engineReplayPosition").textContent();
  const replayedFen = await page.locator(".chessboard").getAttribute("data-board-position");
  if (!latestLabel?.includes("Aktuelle Stellung · 2 / 2")) throw new Error("Replay forward did not return to the live position: " + latestLabel);
  if (replayedFen !== liveFen) throw new Error("Replay forward changed the live sparring position.");
  console.log("App engine replay integration passed: arrows replay the same move sequence without rolling back the live game.");

  // Tapping a piece and destination in a normal training game must launch a visible piece-flight animation.
  await page.evaluate(() => {
    currentPage = "lesson"; activeLesson = LESSONS.london; guided = false;
    game = parseFen(START_FEN); history = []; lessonPly = 0; selected = -1; pendingPromotion = null; lastMove = null;
    settings.pieceAnimationMs = 220;
    window.__cmPieceFlightCount = 0;
    const nativeAnimate = Element.prototype.animate;
    Element.prototype.animate = function(keyframes, options) {
      if (this.classList?.contains("cm-piece-flight")) window.__cmPieceFlightCount++;
      return nativeAnimate.call(this, keyframes, options);
    };
    renderLesson();
  });
  await page.locator('[data-square="100"]').click(); // e2
  await page.locator('[data-square="68"]').click();  // e4
  await page.waitForFunction(() => window.__cmPieceFlightCount >= 1);
  console.log("Tap move animation passed: a piece flies from its source square to its destination in normal training.");

  // Drag-and-drop must execute a legal move, not merely select a square.
  await page.evaluate(() => {
    currentPage = "engine";
    enginePendingMove = null; engineReplayIndex = null; enginePuzzleMode = false;
    engineCoachMode = false; engineBusy = false; engineTask = null; enginePlayerSide = 1;
    settings.pieceAnimationMs = 220;
    game = parseFen(START_FEN); engineGameHistory = []; engineGameMoves = [];
    pendingPromotion = null; selected = -1; lastMove = null; renderEngine();
  });
  const dragFrom = await page.locator('[data-square="100"]').boundingBox();
  const dragTo = await page.locator('[data-square="68"]').boundingBox();
  if (!dragFrom || !dragTo) throw new Error("Could not locate the e2/e4 squares for drag test.");
  await page.mouse.move(dragFrom.x + dragFrom.width / 2, dragFrom.y + dragFrom.height / 2);
  await page.mouse.down();
  await page.waitForSelector('.square.target[data-square="68"]', { timeout: 5000 });
  const dragTargetMarkers = await page.locator(".square.target, .square.capture-target").count();
  if (dragTargetMarkers < 2) throw new Error("Legal target dots must appear as soon as a piece is picked up for dragging.");
  await page.mouse.move(dragTo.x + dragTo.width / 2, dragTo.y + dragTo.height / 2, { steps: 6 });
  await page.mouse.up();
  try {
    await page.waitForFunction(() => engineGameMoves.some(move => move.uci === "e2e4"), undefined, { timeout: 5000 });
  } catch (error) {
    const debug = await page.evaluate(() => ({
      pointerActive: !!boardPointerDrag,
      selected,
      currentPage,
      gameFen: fen(game),
      moves: engineGameMoves.map(move => move.uci),
      engineBusy,
      engineTask: engineTask?.kind || null
    }));
    throw new Error("Drag failed to commit e2-e4: " + JSON.stringify(debug) + " · " + error.message);
  }
  await page.waitForFunction(() => engineGameMoves.length >= 2 && !engineBusy && engineTask === null, undefined, { timeout: 90000 });
  await page.waitForFunction(() => window.__cmPieceFlightCount >= 2, undefined, { timeout: 10000 });
  await page.waitForSelector('#engineBestMoves [data-engine-hints-ready="true"]', { timeout: 90000 });
  if (!(await page.locator('[data-square="68"] .board-piece').count())) throw new Error("Dragging e2 to e4 did not move the pawn.");
  console.log("Board drag integration passed: the piece follows the pointer, lands smoothly and Stockfish replies with its own animated move.");

  await page.evaluate(() => {
    game = parseFen("4k3/8/8/8/8/8/4R3/4K3 b - - 0 1");
    enginePlayerSide = -1; selected = -1; engineGameHistory = []; engineGameMoves = []; renderEngine();
  });
  if (!(await page.locator('.square.in-check[data-square="4"]').count())) throw new Error("The checked black king on e8 is not highlighted red.");

  await page.evaluate(() => {
    currentPage = "engine"; settings.pieceSet = "classic"; enginePlayerSide = 1;
    engineReplayIndex = null; engineGameHistory = []; engineGameMoves = [];
    game = parseFen(START_FEN); selected = -1; pendingPromotion = null; renderEngine();
  });
  const classicVectorPieces = await page.locator(".chessboard .piece-svg svg").count();
  if (classicVectorPieces !== 32) throw new Error("The default Staunton set must render all 32 starting pieces as vector artwork.");
  for (const piece of ["k","q","r","b","n","p"]) {
    if (!(await page.locator('.chessboard [data-piece="' + piece + '"]').count())) throw new Error("Staunton artwork is missing piece type: " + piece);
  }
  console.log("Staunton piece set passed: all six piece types render as self-contained vector artwork.");

  await page.evaluate(() => {
    engineBusy = false; engineTask = null; enginePlayerSide = 1; engineCoachMode = true;
    enginePuzzleMode = false; engineReplayIndex = null; engineGameHistory = []; engineGameMoves = [];
    engineHintLines = []; engineHintFen = ""; game = parseFen("k7/3P4/1K6/8/8/8/8/8 w - - 0 1");
    selected = -1; pendingPromotion = null; lastMove = null; renderEngine();
  });
  await page.locator('[data-square="19"]').click();
  await page.locator('[data-square="3"]').click();
  await page.waitForSelector('#promotionBox');
  if (await page.locator('#promotionBox [data-promotion]').count() !== 4) throw new Error("Promotion chooser must offer queen, rook, bishop and knight.");
  await page.locator('#promotionBox [data-promotion="q"]').click();
  await page.waitForFunction(() => game.b[3] === "Q" && status(game).done && checked(game));
  const whitePromotionCommitted = await page.evaluate(() => enginePendingMove === null && engineGameMoves.some(move => move.uci === "d7d8q"));
  if (!whitePromotionCommitted) throw new Error("White's promotion must commit immediately even while the pre-move coach is enabled.");
  if (!(await page.locator('.cm-mate-overlay').count())) throw new Error("White's promotion checkmate did not show the checkmate animation.");
  console.log("White promotion passed: d7-d8=Q works and checkmate animation appears.");
  await page.evaluate(() => {
    currentPage = "lesson"; activeLesson = LESSONS.london; guided = false;
    selected = -1; pendingPromotion = null; history = []; lessonPly = 0;
  });
  for (const promoted of ["r", "b", "n"]) {
    await page.evaluate(() => { game = parseFen("k7/3P4/1K6/8/8/8/8/8 w - - 0 1"); history = []; selected = -1; pendingPromotion = null; renderLesson(); });
    await page.locator('[data-square="19"]').click();
    await page.locator('[data-square="3"]').click();
    await page.waitForSelector('#promotionBox [data-promotion]');
    await page.locator('#promotionBox [data-promotion="' + promoted + '"]').click();
    await page.waitForFunction((kind) => game.b[3] === kind.toUpperCase() && history.some(entry => entry.uci === "d7d8" + kind), promoted);
  }
  console.log("All four promotion types passed: queen in engine sparring, rook/bishop/knight in standard training.");

  await page.evaluate(() => {
    engineBusy = false; engineTask = null; enginePlayerSide = -1; engineCoachMode = true;
    enginePuzzleMode = false; engineReplayIndex = null; engineGameHistory = []; engineGameMoves = [];
    engineHintLines = []; engineHintFen = ""; game = parseFen("8/8/8/8/8/1k6/3p4/K7 b - - 0 1");
    selected = -1; pendingPromotion = null; lastMove = null; renderEngine();
  });
  await page.locator('[data-square="99"]').click();
  await page.locator('[data-square="115"]').click();
  await page.waitForSelector('#promotionBox');
  await page.locator('#promotionBox [data-promotion="q"]').click();
  await page.waitForFunction(() => game.b[115] === "q" && status(game).done && checked(game));
  if (!(await page.locator('.cm-mate-overlay').count())) throw new Error("Black's promotion checkmate did not show the checkmate animation.");
  console.log("Black promotion passed: d2-d1=Q works and checkmate animation appears.");

  await page.evaluate(() => {
    currentPage = "lesson"; activeLesson = LESSONS.london; guided = false;
    game = parseFen("k7/3P4/1K6/8/8/8/8/8 w - - 0 1"); history = []; lessonPly = 0;
    selected = -1; pendingPromotion = null; lastMove = null; renderLesson();
  });
  await page.locator('[data-square="19"]').click();
  await page.locator('[data-square="3"]').click();
  await page.waitForSelector('#promotionBox');
  await page.locator('#promotionBox [data-promotion="q"]').click();
  await page.waitForFunction(() => game.b[3] === "Q" && status(game).done);
  if (!(await page.locator('.cm-mate-overlay').count())) throw new Error("Normal training board promotion did not show its result.");
  console.log("Normal training board promotion passed outside Stockfish.");

  await page.evaluate(() => {
    currentPage = "engine"; enginePlayerSide = 1; engineReplayIndex = null;
    const before = parseFen(START_FEN);
    const played = legal(before).find(move => uci(move) === "e2e4");
    game = apply(before, played); lastMove = [played[0], played[1]];
    engineGameHistory = [{before,who:"player"}];
    engineGameMoves = [{san:"e4",uci:"e2e4",who:"player",beforeFen:START_FEN}];
    engineHintLines = [{cp:25,mate:null,pv:["e7e5","g1f3"]},{cp:15,mate:null,pv:["c7c5","g1f3"]},{cp:10,mate:null,pv:["e7e6","d2d4"]}];
    engineHintFen = fen(game); renderEngine();
  });
  const moveHistory = page.locator(".board-card .v3-moves");
  if (!(await moveHistory.isVisible()) || await moveHistory.locator(".v3-move").count() !== 1) throw new Error("Move history should be visible before fullscreen.");
  await page.locator('[data-action="board-fullscreen"]').click();
  if (!(await page.locator('body.board-fullscreen-mode').count())) throw new Error("Fullscreen board mode did not activate.");
  if (await moveHistory.isVisible()) throw new Error("Move history should be hidden in fullscreen.");
  if (!(await page.locator('#engineBestMoves').isVisible())) throw new Error("Best-move panel is not visible in fullscreen.");
  await page.locator('[data-action="board-fullscreen"]').click();
  if (await page.locator('body.board-fullscreen-mode').count()) throw new Error("Fullscreen board mode did not exit.");
  if (!(await moveHistory.isVisible()) || await moveHistory.locator(".v3-move").count() !== 1) throw new Error("Move history did not return after leaving fullscreen.");
  console.log("Fullscreen history passed: move list is hidden only in fullscreen and restored on exit; live best moves remain visible.");

  await page.evaluate(() => {
    data.v4.chessCom.games = [{
      id: "quick-training-test", opponent: "Test", date: new Date().toISOString(),
      errors: [{
        beforeFen: "k7/3P4/1K6/8/8/8/8/8 w - - 0 1",
        bestMoveUci: "d7d8q", bestMove: "Dame nach d8", playedMove: "d7d8n",
        loss: 1.2, kind: "Blunder", phase: "endgame", ply: 1
      }]
    }];
    data.v4.chessCom.trainingReviews = {};
    if (masteryQuickPlan().kind !== "personal") throw new Error("Quick Training should prioritize a position from the user's own analyzed games.");
    masteryQuickStart();
  });
  await page.waitForSelector(".cc-personal-source");
  if (!(await page.locator(".cc-personal-source").textContent()).includes("Blunder")) throw new Error("Quick Training did not open the personal game-error exercise.");
  console.log("One-tap Smart Training passed: a saved personal game error is selected before the public daily puzzle.");

  await page.evaluate(() => { currentPage = "settings"; renderSettings(); });
  for (const style of ["filled", "bold"]) {
    await page.locator('[data-action="piece-set"][data-value="' + style + '"]').click();
    if (!(await page.locator('.settings-preview-board .piece.set-' + style).count())) throw new Error("Piece set did not render in settings preview: " + style);
  }
  console.log("Board cosmetics passed: red check marker, mate animation, fullscreen and solid piece sets.");
  if (pageErrors.length) throw new Error("Uncaught app runtime errors after navigation and interaction: " + pageErrors.join(" | "));
} finally {
  if (browser) await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
