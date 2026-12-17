import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";

const root = process.cwd();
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

  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: "domcontentloaded" });

  const result = await page.evaluate(() => new Promise((resolveResult, rejectResult) => {
    const worker = new Worker("./stockfish-worker.js?v=4.5.3");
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
  }));

  if (!result.ready || !result.uciHandshake || !result.bestmove) {
    throw new Error("Stockfish smoke test did not complete: " + JSON.stringify(result));
  }

  console.log("Stockfish browser smoke test passed:");
  console.log(JSON.stringify(result, null, 2));
} finally {
  if (browser) await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
