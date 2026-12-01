Roblox-style front end for ro26 / webblox
=========================================
What changed (everything else is your original build, untouched):
  index.svg / index.html   new Roblox layout: header, sidebar, Home, Continue, Top Experiences,
                           game page, footer, chat bar. Same element IDs as before, so
                           js/launcher.js (search, join, servers, sign-in, friends, avatar) still drives it.
  css/roblox.css           dark Roblox theme, loaded after css/app.css
  js/roblox-ui.js          sidebar / chat bar / user-block wiring
  img/                     logo + badges from the roblox-clone
  build.py                 regenerates index.html and index.svg (needs /home/claude paths edited
                           to your own: dialogs.xhtml + the original index.svg)

Deploy: upload this folder's contents unchanged to a jsDelivr-served branch and open
  https://cdn.jsdelivr.net/gh/<user>/<repo>@<branch>/index.svg
as described in JSDELIVR.txt. sw.js (HTML type fix) and player/sw.js (COOP/COEP) still register
from the page, and scramjet/ + controller/ are used by browser.html (roblox.com sign-in / Marketplace etc.).

Update: roblox.com login + 404 fix
----------------------------------
* sw.js now routes /~/sj/ requests to the scramjet controller (it never did, which is why those
  URLs returned 404 on Live Server). sw.js.map was removed because sw.js is no longer minified.
* Sign-in now opens on "Log in": the real roblox.com login page runs inside the dialog (browser.html?embed=1),
  and the dialog closes by itself once you are logged in. Username / Quick sign-in / Cookie remain as options.
* IMPORTANT after updating: the browser keeps the OLD service worker. Once, open DevTools ->
  Application -> Service Workers -> Unregister (or Clear site data), then hard reload.

Update: Password first
----------------------
* Sign-in tabs are now: Password | roblox.com | Quick sign-in | Cookie, and the dialog opens on Password
  (username + password form, cursor in the username box). Cookie is last.
* If Roblox wants a CAPTCHA, the Password tab still jumps to Cookie for you, same as before.
* To open on the embedded roblox.com login instead, set DEFAULT_TAB to "browser" in js/roblox-ui.js.
* build.py was updated with the same order, so rebuilding keeps it.
* After deploying, unregister the old service worker / clear site data once, then hard reload.

Update: player runs on jsDelivr (one service worker, same tab, XHTML page)
--------------------------------------------------------------------------
Problem: the player registered its own worker at player/sw.js, and jsDelivr answered that script with a
403, so "Couldn't start Roblox" appeared. It also opened in a new tab.
* sw.js (root) is now the only worker. It contains everything player/sw.js did (isolation headers,
  engine streamed from Roblox's CDN, the bridge to the player page), scoped to player/ only. Roblox
  requests are only taken over while a player page is connected, so the launcher is unaffected.
* player/index.svg is the player as XHTML inside an SVG (same trick as index.svg), so it opens as a real
  page on jsDelivr. Launching a game goes straight to it. player/index.html still exists.
  build_player_svg.py regenerates player/index.svg from player/index.html.
* player/boot.js uses ../sw.js instead of registering player/sw.js, and Leave / Back goes to
  ../index.svg (a folder URL is just a file listing on jsDelivr).
* Play now starts the game in THIS tab (launcher, game page, and the roblox.com Play button in the
  sign-in browser). Use the browser's back button, or Leave, to return.
* player/sw.js is no longer used. launcher.js also removes any old worker registered at player/.
* The .map files for the edited scripts were removed (they no longer matched).

After deploying: purge the jsDelivr cache for the changed files, then in DevTools -> Application ->
Service Workers click Unregister (or Clear site data) and hard reload, once.
