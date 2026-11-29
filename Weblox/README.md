# WeBlox mirror — deploy files

Three files, no dependencies, no build step. Needs Node 18+.

| File | What it is |
|---|---|
| `mirror.mjs` | The whole server: proxies the live site, removes the site lock, caches everything |
| `engine-assets.txt` | The 89 engine files, used to pre-warm the cache before anyone joins |
| `roblox.svg` | Page that hosts the game (SVG document, frame inside `foreignObject`) |
| `main.js` / `main.css` | Loaded by `roblox.svg` by relative path (`<script href="main.js">`, `<?xml-stylesheet href="main.css"?>`) |
| `flags.json` | Engine flags merged into `PinnedFlags.json` (graphics quality, frame cap) |
| `ui/ui.css` + `ui/fonts/` | The dark launcher theme ported from roblox-clone-master |

## Run

```bash
node mirror.mjs --port=8080
```

Then open `http://localhost:8080/blox/?placeId=183364845`, or `http://localhost:8080/roblox.svg?placeId=183364845`.

Options (flags or environment variables):

| Flag | Env | Default |
|---|---|---|
| `--port` | `PORT` | `8080` |
| `--host` | `HOST` | `0.0.0.0` |
| `--cache` | `CACHE_DIR` | `./cache` |
| `--upstream` | `UPSTREAM` | `https://weblox.chedar.dev` |
| `--prefix` | `PREFIX` | `/blox` |
| `--warm=0` | `WARM=0` | warming on |

`GET /healthz` reports what the process is doing.

## Why the first join is fast

1. **On boot** the server starts pulling the 89 engine files into `cache/`
   (~180 MB: the 102 MB `WebClient.wasm`, the 31 MB shader pack, fonts, content).
   This happens before anyone visits, so visitors read from local disk.
2. **On first page view** anything the boot warm missed is fetched in the background.
3. **Every 200 response is cached** — not just the engine — and the multi-megabyte
   ones are brotli-compressed once, off the request path (roughly a quarter of the
   bytes over the wire).
4. **`/blox/` preloads the four big engine files** while the launcher is on screen,
   so a join does not start that download at the moment you press Play.
5. **Engine responses go out `max-age=31536000, immutable`**, so the second join in
   the same browser downloads nothing at all.

Keep `cache/` between restarts — that is the whole point. A cold cache costs one
upstream pull (~2–4 minutes here); a warm one starts serving immediately.

## HTTPS is required

Service workers, `crossOriginIsolated` and `SharedArrayBuffer` all need a secure
context. `http://localhost` counts, a public `http://` host does not. Put this
behind TLS (nginx, Caddy, Cloudflare Tunnel) or terminate TLS in the process.

## Embedding it on your site

Opening `/blox/` or `/roblox.svg` **directly** works: the server sends

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
Cross-Origin-Resource-Policy: cross-origin
```

so the page is cross-origin isolated and the engine gets `SharedArrayBuffer`.

Framing it from another page only works if **that page** also sends
`Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`.
Isolation cannot be granted to a frame by the frame — if the top-level page does not
opt in, the frame loads but has no `SharedArrayBuffer` and the game will not start.

```html
<iframe src="https://your-host/blox/?placeId=183364845"
        width="960" height="540" allowfullscreen></iframe>
```

With `COEP: require-corp` on that page, its own images/CSS also need
`Cross-Origin-Resource-Policy: cross-origin`.

## Static hosts (jsDelivr, GitHub Pages, any CDN)

`roblox.svg` + `main.js` + `main.css` are plain static files and load each other by
relative path, so they run from any static host. **The server cannot.** jsDelivr serves
files out of GitHub or npm and never executes Node: there is no process to proxy
`weblox.chedar.dev`, no way to patch the sitelock out of `host.js`, and no way to send
`Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy`. Without those headers
there is no `SharedArrayBuffer`, so the engine will not start.

So: static host for the shell, Node host for the mirror. Point the shell at the mirror
with `data-mirror` (edit the `data-mirror` attribute on the `<svg>`) or per URL:

```
roblox.svg?placeId=183364845&mirror=https://mirror.example/blox/
```

`mirror.mjs` runs anywhere Node 18+ does: a VPS, Railway, Fly, Render, or your own
machine behind a Cloudflare Tunnel. Anything that runs a long-lived Node process works;
static hosts and Workers-only runtimes do not.

## Graphics

The deployed client pins `DFIntDebugFRMQualityLevelOverride` to `1`, the lowest
graphics level. `flags.json` is merged over the (24k entry) `applicationSettings`
in `engine/PinnedFlags.json` on the way through, so anything you put there wins for
this mirror only:

```json
{
  "DFIntDebugFRMQualityLevelOverride": "10",
  "DFIntTaskSchedulerTargetFps": "240"
}
```

`10` is maximum quality, `1` is what the live site uses. If your machine struggles,
try `5`–`7`; `DFIntTaskSchedulerTargetFps` lifts the default 60 FPS cap (`0` leaves
it alone). Restart after editing — the file is read once per boot. The response
carries `X-Mirror-Flags: <count>` so you can confirm it applied.

## Launcher UI

`ui/ui.css` is injected after the site's own `host.css` and flips the launcher to the
`roblox-clone-master` look: `#232527` page, `#191b1d` bars, `#393b3d` raised surfaces,
Builder Sans / Gotham, 175 px sidebar, 150 px game cards. The fonts in `ui/fonts/`
are served locally, so nothing is fetched from a font CDN.

It only restyles — the launcher's DOM, search, dialogs and account menu are untouched.
The `--ui-font` line carries `!important` because `host.js` writes that variable
inline from its Settings font picker; drop the `!important` if you would rather keep
that picker working. Edit and restart: the sheet is cache-busted per boot.

## If the engine stops right after `[WASM-TIMING] preInit`

That is the point where the client has the WebGPU device and the wasm heap, and is
then handed `WebClient.wasm` and the content packs. Run the server with logging:

```bash
node mirror.mjs --port=8080 --log
```

Every request prints as `<status> <path> <cache|upstream> <ms>`. What to look for:

- **No line at all for `/blox/engine/WebClient.wasm`** — the request never reached the
  server (service worker or the page's own prefetch is holding it).
- **`200 ... 20000ms`** on a content file — the upstream was slow on that one file; it
  is on disk afterwards.
- **`4xx` / `5xx`** — that path is the failure, paste the line.

`WebClient.wasm` is deliberately served **uncompressed** (102 MB) because the engine
compiles it with WebAssembly streaming compilation, where a `Content-Encoding` on that
specific response is one more thing that can fail. Everything else still gets brotli.

## Reverse proxy (nginx)

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_buffering off;          # the wasm is 100 MB; do not buffer it to disk
    proxy_read_timeout 300s;
}
```
