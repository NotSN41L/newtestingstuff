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
