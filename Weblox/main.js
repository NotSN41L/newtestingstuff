/* roblox.svg's script.
 *
 * Loaded by the SVG document itself (`<script href="main.js">`), so it runs as a
 * normal document script and can touch the XHTML inside foreignObject. It:
 *
 *   ?placeId=183364845    which experience to open
 *   ?mirror=https://...   where the mirror lives (default: ./blox/ next to this file)
 *   ?wisp=wss://...       optional Wisp relay override, passed through to the app
 *
 * Served from anywhere static — a folder, GitHub Pages, jsDelivr — as long as the
 * mirror is reachable. Note that a static host cannot provide the COOP/COEP headers
 * the engine needs; open the mirror itself (or this SVG served by the mirror) when
 * you want the game to actually start.
 */

(function () {
  "use strict";

  var params = new URLSearchParams(location.search);
  var place = params.get("placeId") || params.get("place") || "";
  var mirrorParam = params.get("mirror") || params.get("proxy");
  var wisp = params.get("wisp");

  var root = document.documentElement;
  var base = mirrorParam || root.getAttribute("data-mirror") || "./blox/";

  var target;
  try {
    // Trailing slash matters: the app resolves host.js, sw.js and engine/ against it.
    target = new URL(base, location.href);
    if (!target.pathname.endsWith("/")) target.pathname += "/";
  } catch (error) {
    target = new URL("./blox/", location.href);
  }
  if (place) target.searchParams.set("placeId", place);
  if (wisp) target.searchParams.set("wisp", wisp);

  var frame = document.getElementById("game");
  if (frame) {
    frame.setAttribute("src", target.href);
    frame.setAttribute("allowfullscreen", "allowfullscreen");
  }

  document.title = place ? "Roblox — " + place : "Roblox";

  // Same-origin only: if this SVG came from the mirror, the frame's isolation can be
  // read and reported. From a static host the read throws and the notice stays hidden.
  var notice = document.getElementById("notice");
  if (notice && frame) {
    frame.addEventListener(
      "load",
      function () {
        try {
          if (frame.contentWindow && frame.contentWindow.crossOriginIsolated === false) {
            notice.textContent =
              "This page is not cross-origin isolated, so the engine cannot start here. Open the same URL directly, or serve it with COOP/COEP.";
            notice.removeAttribute("hidden");
          }
        } catch (error) {
          /* cross-origin: cannot inspect, which is itself the answer */
        }
      },
      { once: true }
    );
  }
})();
