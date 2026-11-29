#!/usr/bin/env node
/**
 * WeBlox mirror — the deployed site at https://weblox.chedar.dev/blox/, served
 * from your own host with its site lock removed.
 *
 *   node mirror.mjs --port=8080                 # http://localhost:8080/blox/
 *   PORT=8080 CACHE_DIR=/var/cache/weblox node mirror.mjs
 *
 * What it does:
 *   * proxies every file of the site path-for-path, so index.html, host.js,
 *     host.css, epoxy.mjs, sw.js and /blox/engine/* all come from the live site
 *     and can never drift from it;
 *   * patches exactly three things on the way through — the `crossOriginIsolated`
 *     gate in host.js (the site lock), Cloudflare's challenge/analytics scripts,
 *     and the Wisp/proxy defaults (this host has no /wisp/ or /logon);
 *   * caches every 200 response on disk, brotli-compresses the multi-megabyte
 *     ones, and revalidates the two patched files;
 *   * starts pulling the engine assets the moment it boots, so the first person
 *     to join is reading from disk instead of the open internet;
 *   * serves /roblox.svg, a one-file page that hosts the game (SVG document with
 *     the frame inside a foreignObject).
 *
 * Requires nothing but Node 18+. No dependencies, no build step.
 */

import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile, unlink } from "node:fs/promises";
import { brotliCompress, constants as zlibConstants } from "node:zlib";
import { promisify } from "node:util";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PassThrough, Readable } from "node:stream";

const brotli = promisify(brotliCompress);

const args = new Map();
for (let i = 2; i < process.argv.length; i++) {
  const flag = process.argv[i];
  if (!flag.startsWith("--")) continue;
  const [key, inline] = flag.slice(2).split("=");
  args.set(key, inline ?? process.argv[++i] ?? "true");
}

const PORT = Number(args.get("port") ?? process.env.PORT ?? 8080);
const HOST = args.get("host") ?? process.env.HOST ?? "0.0.0.0";
const UPSTREAM = (args.get("upstream") ?? process.env.UPSTREAM ?? "https://weblox.chedar.dev").replace(/\/+$/, "");
const PREFIX = (args.get("prefix") ?? process.env.PREFIX ?? "/blox").replace(/\/+$/, "");
const CACHE_DIR = resolve(args.get("cache") ?? process.env.CACHE_DIR ?? "./cache");
const WARM = (args.get("warm") ?? process.env.WARM ?? "1") !== "0";
// --log prints one line per request. When the engine stops at a specific file,
// that line is the fastest way to see it.
const LOG = (args.get("log") ?? process.env.LOG ?? "0") !== "0";
const HERE = fileURLToPath(new URL(".", import.meta.url));
const ASSET_LIST = join(HERE, "engine-assets.txt");
const SVG_FILE = join(HERE, "roblox.svg");
const UI_DIR = join(HERE, "ui");
// Bumped every boot so an edited ui.css is never served from a stale browser cache
// (the files themselves go out immutable).
const UI_VERSION = String(Date.now());
const FLAGS_FILE = join(HERE, "flags.json");

// Both documents and their subresources are cross-origin isolated (SharedArrayBuffer), and
// CORP: cross-origin so a page on another site can frame this one under COEP: require-corp.
const ISOLATION = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Resource-Policy": "cross-origin",
};

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".pack": "application/octet-stream",
  ".data": "application/octet-stream",
  ".mesh": "application/octet-stream",
  ".rbxm": "application/octet-stream",
  ".dds": "application/octet-stream",
  ".tex": "application/octet-stream",
};

function typeFor(pathname) {
  return TYPES[extname(pathname).toLowerCase()] ?? "application/octet-stream";
}

// ---- patches ---------------------------------------------------------------

// The site lock. The deployed host.js throws unless the document is cross-origin
// isolated, which a third-party frame cannot promise on its own.
function patchHostJs(text) {
  const gate = text.indexOf("if (!window.crossOriginIsolated)");
  if (gate < 0) return text;
  const open = text.indexOf("{", gate);
  const close = text.indexOf("}", open);
  if (open < 0 || close < 0) return text;
  const notice = 'if (!window.crossOriginIsolated) { console.warn("[mirror] not cross-origin isolated; site lock removed, booting anyway"); }';
  return `${text.slice(0, gate)}${notice}${text.slice(close + 1)}`;
}

// Cloudflare's challenge script reads window.parent.location (unreachable from a
// frame on another origin) and its beacon posts to /cdn-cgi/rum, which only exists
// on their edge. The Wisp/proxy defaults point at the deployed relay, because this
// host serves neither /wisp/ nor /logon.
function patchIndexHtml(text) {
  let out = text.replace(/<script>(?:(?!<\/script>)[\s\S])*?__CF\$cv\$params(?:(?!<\/script>)[\s\S])*?<\/script>/, "");
  out = out.replace(/<script[^>]*cloudflareinsights[^>]*><\/script>/, "");

  const config = [
    "<script>",
    "(function () {",
    "  var params = new URLSearchParams(location.search);",
    "  try {",
    "    if (!params.has('wisp') && !localStorage.getItem('blox.wisp')) localStorage.setItem('blox.wisp', 'wss://weblox.chedar.dev/wisp/');",
    "    if (!params.has('proxy') && localStorage.getItem('blox.proxy') === null) localStorage.setItem('blox.proxy', '');",
    "  } catch (e) {}",
    "})();",
    "</script>",
    "",
  ].join("\n");

  // Start pulling the engine while the launcher is still on screen, so a join
  // reads it from the HTTP cache instead of starting the download.
  const prefetch = [
    '<link rel="prefetch" href="engine/WasmPlayer.js" as="script">',
    '<link rel="prefetch" href="engine/WebClient.js" as="script">',
    '<link rel="prefetch" href="engine/WebClient.wasm" as="fetch" crossorigin="anonymous">',
    '<link rel="prefetch" href="engine/shaders/shaders_webgpu.pack" as="fetch" crossorigin="anonymous">',
    "",
  ].join("\n");

  // This is the Roblox site as far as the page is concerned: title, loading card
  // and any other copy that carried the other name.
  out = out.replaceAll("WeBlox", "Roblox");

  // The launcher theme, served from /ui/ (outside the /blox/ scope so the site's
  // own service worker never sees it).
  out = out.replace('<link rel="stylesheet" href="host.css">', `<link rel="stylesheet" href="host.css">\n  <link rel="stylesheet" href="/ui/ui.css?v=${UI_VERSION}">`);

  const anchor = '<script type="module" src="host.js"></script>';
  // skin.js adds the chrome the launcher markup has no element for (top links,
  // Download, account card, "Home" heading). It waits for .home itself.
  const skin = `<script src="/ui/skin.js?v=${UI_VERSION}" defer></script>`;
  if (out.includes(anchor)) out = out.replace(anchor, prefetch + config + anchor + skin);
  return out;
}

// ---- engine flags ----------------------------------------------------------
// The deployed client pins DFIntDebugFRMQualityLevelOverride to 1 (lowest graphics
// quality) plus ~24k other flags in engine/PinnedFlags.json. flags.json next to
// this file is merged over applicationSettings on the way through, so anything in
// there wins for this mirror only.

let flagOverrides = null;

async function loadFlagOverrides() {
  if (flagOverrides) return flagOverrides;
  try {
    const parsed = JSON.parse(await readFile(FLAGS_FILE, "utf8"));
    flagOverrides = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    flagOverrides = {};
  }
  return flagOverrides;
}

async function serveFlags(req, res, url) {
  const overrides = await loadFlagOverrides();
  const key = keyFor("/engine/PinnedFlags.json");
  let text = null;
  try {
    text = await readFile(join(CACHE_DIR, key), "utf8");
  } catch {
    text = null;
  }
  if (text === null) {
    try {
      const upstream = await fetch(`${UPSTREAM}${url.pathname}${url.search}`);
      text = await upstream.text();
    } catch (error) {
      res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8", ...ISOLATION });
      return res.end(`flags upstream failed: ${error?.message || error}\n`);
    }
  }
  let body;
  try {
    const parsed = JSON.parse(text);
    parsed.applicationSettings = { ...(parsed.applicationSettings ?? {}), ...overrides };
    body = Buffer.from(JSON.stringify(parsed), "utf8");
  } catch {
    body = Buffer.from(text, "utf8");
  }
  res.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.byteLength,
    "Cache-Control": "no-cache",
    "X-Mirror-Flags": String(Object.keys(overrides).length),
    "X-Content-Type-Options": "nosniff",
    ...ISOLATION,
  });
  res.end(req.method === "HEAD" ? undefined : body);
}

// ---- cache -----------------------------------------------------------------

function keyFor(rel) {
  return createHash("sha1").update(rel).digest("hex");
}

function immutable(rel) {
  // The engine and its content are versioned by the site, so a year is safe and
  // makes repeat joins read the browser's own cache.
  if (rel.startsWith("/engine/") || rel.startsWith("/PlatformContent/")) return true;
  return /\.(?:wasm|pack|data|mesh|rbxm|dds|tex|ogg|mp3|m4a|wav|ttf|otf|woff2?|png|jpe?g|webp|svg)$/i.test(rel);
}

function cacheControl(rel) {
  return immutable(rel) ? "public, max-age=31536000, immutable" : "no-cache";
}

async function metaFor(key) {
  try {
    return JSON.parse(await readFile(join(CACHE_DIR, `${key}.json`), "utf8"));
  } catch {
    return null;
  }
}

async function serveCached(req, res, key, rel) {
  const meta = await metaFor(key);
  if (!meta) return false;
  let raw;
  try {
    raw = await stat(join(CACHE_DIR, key));
  } catch {
    return false;
  }
  if (!raw.isFile() || !raw.size) return false;

  // A body that does not match what was recorded when it was stored is damaged
  // (an interrupted write, a short read). Serving it would hand the page a
  // truncated script, so drop it and let the next request fetch it again.
  if (meta.len && raw.size !== meta.len) {
    for (const suffix of ["", ".json", ".br"]) await unlink(join(CACHE_DIR, `${key}${suffix}`)).catch(() => {});
    return false;
  }

  const headers = {
    "Content-Type": meta.type,
    "Cache-Control": cacheControl(rel),
    ETag: `"${key.slice(0, 16)}-${raw.size}"`,
    Vary: "Accept-Encoding",
    "X-Content-Type-Options": "nosniff",
    "X-Mirror-Cache": "hit",
    ...ISOLATION,
  };

  if (req.headers["if-none-match"] === headers.ETag) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }

  let br = null;
  if (!/\.wasm$/i.test(rel) && /\bbr\b/.test(req.headers["accept-encoding"] ?? "")) {
    try {
      const info = await stat(join(CACHE_DIR, `${key}.br`));
      if (info.isFile() && info.size) br = info;
    } catch {
      // not compressed yet
    }
  }

  if (br) {
    headers["Content-Encoding"] = "br";
    headers["Content-Length"] = br.size;
    res.writeHead(200, headers);
    if (req.method === "HEAD") return res.end(), true;
    createReadStream(join(CACHE_DIR, `${key}.br`)).pipe(res);
    return true;
  }

  headers["Content-Length"] = raw.size;
  res.writeHead(200, headers);
  if (req.method === "HEAD") return res.end(), true;
  createReadStream(join(CACHE_DIR, key)).pipe(res);
  return true;
}

// Brotli runs one file at a time, off the request path: 100 MB of wasm at quality 5
// is a few seconds of CPU and roughly a quarter of the bytes over the wire.
const compressQueue = [];
let compressing = false;
// The upstream is inconsistent about this (`binary/octet-stream` for the shader
// pack, `font/otf` for what is really an archive), so the extension decides.
const COMPRESSIBLE_TYPE = /^(?:application\/wasm|application\/(?:octet|binary)-stream|text\/|application\/json)/;
const COMPRESSIBLE_EXT = /\.(?:wasm|pack|data|mesh|rbxm|js|mjs|css|json|html|xml|svg|txt)$/i;
// .wasm stays uncompressed on purpose: the engine compiles it with
// WebAssembly streaming compilation, and a Content-Encoding on that response is
// one more thing that can go wrong in the one request that must never fail.
const INCOMPRESSIBLE_EXT = /\.(?:wasm|ttf|otf|woff2?|ogg|mp3|m4a|wav|png|jpe?g|webp|dds|tex)$/i;

function compressible(rel, type) {
  if (rel && INCOMPRESSIBLE_EXT.test(rel)) return false;
  if (rel && COMPRESSIBLE_EXT.test(rel)) return true;
  return COMPRESSIBLE_TYPE.test(type ?? "");
}

function queueCompression(key, rel, type, size) {
  if (size < 512 * 1024 || !compressible(rel, type)) return;
  compressQueue.push({ key });
  void runCompression();
}

async function runCompression() {
  if (compressing) return;
  compressing = true;
  try {
    while (compressQueue.length) {
      const { key } = compressQueue.shift();
      const source = join(CACHE_DIR, key);
      const target = join(CACHE_DIR, `${key}.br`);
      try {
        await stat(target);
        continue;
      } catch { }
      try {
        const raw = await readFile(source);
        const packed = await brotli(raw, {
          params: {
            [zlibConstants.BROTLI_PARAM_QUALITY]: 5,
            [zlibConstants.BROTLI_PARAM_SIZE_HINT]: raw.length,
          },
        });
        if (packed.length < raw.length) await writeFile(target, packed);
      } catch {
        // Compression is an optimisation; a failure just means the raw file is served.
      }
    }
  } finally {
    compressing = false;
  }
}

async function store(key, body, type, rel, expected) {
  // Only a complete body is worth keeping.
  if (expected && body.length !== Number(expected)) return;
  try {
    await mkdir(CACHE_DIR, { recursive: true });
    const partial = join(CACHE_DIR, `${key}.${process.pid}.part`);
    await writeFile(partial, body);
    await rename(partial, join(CACHE_DIR, key));
    await writeFile(join(CACHE_DIR, `${key}.json`), JSON.stringify({ type, len: body.length }));
    queueCompression(key, rel, type, body.length);
  } catch {
    // Best effort: the response already went out.
  }
}

// ---- proxy -----------------------------------------------------------------

async function proxy(req, res, url) {
  const pathname = url.pathname;
  const startedAt = Date.now();
  if (LOG) {
    res.on("finish", () => {
      console.log(`${res.statusCode} ${pathname} ${res.getHeader("X-Mirror-Cache") === "hit" ? "cache" : "upstream"} ${Date.now() - startedAt}ms`);
    });
  }
  if (pathname === PREFIX) {
    res.writeHead(308, { Location: `${PREFIX}/${url.search}`, ...ISOLATION });
    return res.end();
  }

  const rel = pathname.slice(PREFIX.length) || "/";
  const key = keyFor(rel);
  if (rel === "/engine/PinnedFlags.json") return void (await serveFlags(req, res, url));
  if (!req.headers.range && (await serveCached(req, res, key, rel))) return;

  const forward = {};
  for (const name of ["accept", "range", "user-agent"]) {
    if (req.headers[name]) forward[name] = req.headers[name];
  }

  let upstream;
  try {
    upstream = await fetch(`${UPSTREAM}${pathname}${url.search}`, {
      method: req.method,
      headers: forward,
      redirect: "follow",
    });
  } catch (error) {
    res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8", ...ISOLATION });
    return res.end(`upstream failed: ${error?.message || error}\n`);
  }

  const isPage = rel === "/" || rel === "/index.html";
  const patchable = rel === "/host.js" || isPage;

  if (patchable && upstream.ok) {
    const text = await upstream.text();
    const patched = Buffer.from(isPage ? patchIndexHtml(text) : patchHostJs(text), "utf8");
    res.writeHead(200, {
      "Content-Type": isPage ? "text/html; charset=utf-8" : "text/javascript; charset=utf-8",
      "Content-Length": patched.byteLength,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "X-Mirror-Patched": "1",
      ...ISOLATION,
    });
    res.end(req.method === "HEAD" ? undefined : patched);
    // A page view is the signal that someone is about to join; fill in anything
    // the boot warm did not get to yet.
    void warmEngine("page visit");
    return;
  }

  const type = upstream.headers.get("content-type") ?? typeFor(rel);
  const declared = upstream.headers.get("content-length");
  const headers = {
    "Content-Type": type,
    "Cache-Control": cacheControl(rel),
    "X-Content-Type-Options": "nosniff",
    ...ISOLATION,
  };
  if (declared) headers["Content-Length"] = declared;
  res.writeHead(upstream.status, headers);
  if (req.method === "HEAD" || !upstream.body) return res.end();

  const body = Readable.fromWeb(upstream.body);
  const cacheable = upstream.status === 200 && !url.search && !req.headers.range;
  const buffered = !declared || Number(declared) <= 4 * 1024 * 1024;

  // Small files are buffered and written at the end; large ones are written as they
  // stream past. The write stream is opened *before* the body is piped, and both
  // consumers hang off one PassThrough: attaching a writer after an await would let
  // the first chunks flow past it and cache a truncated file (a page then loads a
  // script whose first line is the middle of a statement).
  let file = null;
  let partial = null;
  let written = 0;
  const chunks = [];
  if (cacheable && !buffered) {
    try {
      await mkdir(CACHE_DIR, { recursive: true });
      partial = join(CACHE_DIR, `${key}.${process.pid}.${Date.now()}.part`);
      file = createWriteStream(partial);
    } catch {
      file = null;
    }
  }

  const hub = new PassThrough();
  body.on("error", () => { hub.destroy(); res.destroy(); });

  hub.pipe(res);
  if (cacheable) {
    if (buffered) {
      hub.on("data", (chunk) => chunks.push(chunk));
      hub.on("end", () => void store(key, Buffer.concat(chunks), type, rel, declared));
    } else if (file) {
      hub.on("data", (chunk) => { written += chunk.length; });
      hub.pipe(file);
      file.on("finish", async () => {
        if (declared && Number(declared) !== written) {
          await unlink(partial).catch(() => {});
          return;
        }
        try {
          await rename(partial, join(CACHE_DIR, key));
          await writeFile(join(CACHE_DIR, `${key}.json`), JSON.stringify({ type, len: written }));
          queueCompression(key, rel, type, written);
        } catch { }
      });
      file.on("error", () => { try { file.destroy(); } catch { } });
    }
  }
  body.pipe(hub);
}

// ---- pre-warming -----------------------------------------------------------

let warming = false;

async function selfGet(path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 180_000);
  try {
    const response = await fetch(`http://127.0.0.1:${PORT}${PREFIX}${path}`, { signal: controller.signal });
    await response.arrayBuffer().catch(() => null);
    return response.status;
  } catch {
    return 0;
  } finally {
    clearTimeout(timer);
  }
}

async function warmEngine(reason = "boot") {
  if (warming) return;
  warming = true;
  const started = Date.now();
  try {
    let list;
    try {
      list = (await readFile(ASSET_LIST, "utf8")).split("\n").map((line) => line.trim()).filter(Boolean);
    } catch {
      return;
    }
    let fetched = 0;
    let bytes = 0;
    let failed = 0;
    const queue = [...list];
    const worker = async () => {
      for (;;) {
        const path = queue.shift();
        if (!path) return;
        const meta = await metaFor(keyFor(path));
        if (meta) {
          // Already on disk, but a previous run may have died before compressing it.
          queueCompression(keyFor(path), path, meta.type, meta.len ?? 0);
          continue;
        }
        const before = 0;
        const status = await selfGet(path);
        if (status === 200) {
          fetched++;
          const after = await stat(join(CACHE_DIR, keyFor(path))).then((i) => i.size).catch(() => 0);
          bytes += after - before;
        } else {
          failed++;
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`  prewarm (${reason}): ${fetched} fetched, ${failed} failed, ${(bytes / 1048576).toFixed(1)} MB in ${seconds}s`);
  } finally {
    warming = false;
  }
}

// ---- server ----------------------------------------------------------------

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  const pathname = url.pathname;

  if (pathname === PREFIX || pathname.startsWith(`${PREFIX}/`)) return void (await proxy(req, res, url));

  if (pathname === "/roblox.svg" || pathname === "/") {
    if (pathname === "/") {
      res.writeHead(302, { Location: `${PREFIX}/`, ...ISOLATION });
      return res.end();
    }
    let svg;
    try {
      svg = await readFile(SVG_FILE);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("roblox.svg is missing next to mirror.mjs\n");
    }
    res.writeHead(200, {
      "Content-Type": "image/svg+xml",
      "Content-Length": svg.byteLength,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      ...ISOLATION,
    });
    return res.end(svg);
  }

  // roblox.svg pulls these two by relative path.
  if (pathname === "/main.js" || pathname === "/main.css") {
    let body;
    try {
      body = await readFile(join(HERE, pathname));
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("404\n");
    }
    res.writeHead(200, {
      "Content-Type": typeFor(pathname),
      "Content-Length": body.byteLength,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      ...ISOLATION,
    });
    return res.end(req.method === "HEAD" ? undefined : body);
  }

  if (pathname === "/ui" || pathname.startsWith("/ui/")) {
    const file = resolve(join(UI_DIR, pathname.slice(4) || "ui.css"));
    if (!file.startsWith(UI_DIR + "/")) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("403\n");
    }
    let body;
    try {
      body = await readFile(file);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("404\n");
    }
    res.writeHead(200, {
      "Content-Type": typeFor(file),
      "Content-Length": body.byteLength,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      ...ISOLATION,
    });
    return res.end(req.method === "HEAD" ? undefined : body);
  }

  if (pathname === "/healthz") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    return res.end(JSON.stringify({ ok: true, upstream: UPSTREAM, prefix: PREFIX, cache: CACHE_DIR }, null, 2));
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("404\n");
});

server.listen(PORT, HOST, async () => {
  console.log(`weblox mirror on http://${HOST}:${PORT}/`);
  console.log(`  ${PREFIX}/          the live site, proxied, site lock removed`);
  console.log(`  /roblox.svg    single-file page that hosts the game`);
  console.log(`  cache          ${CACHE_DIR}`);
  console.log(`  upstream       ${UPSTREAM}`);
  if (WARM) void warmEngine("boot");
  else console.log("  prewarm        disabled (WARM=0)");
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
