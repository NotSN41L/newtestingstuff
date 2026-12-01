#!/usr/bin/env python3
"""Builds index.html (normal page) and index.svg (jsDelivr entry: XHTML inside foreignObject)."""
import re, urllib.parse
from xml.dom import minidom

P = {
 "home":"M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z",
 "profile":"M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z",
 "msg":"M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z",
 "friends":"M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z",
 "avatar":"M20.5 6c-2.61.7-5.67 1-8.5 1s-5.89-.3-8.5-1L3 8c1.86.5 4 .83 6 1v13h2v-6h2v6h2V9c2-.17 4.14-.5 6-1l-.5-2zM12 6c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2z",
 "inv":"M20 2H4c-1 0-2 .9-2 2v3.01c0 .72.43 1.34 1 1.69V20c0 1.1 1.1 2 2 2h14c.9 0 2-.9 2-2V8.7c.57-.35 1-.97 1-1.69V4c0-1.1-1-2-2-2zm-5 12H9v-2h6v2zm5-7H4V4h16v3z",
 "trade":"M6.99 11L3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z",
 "blog":"M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z",
 "store":"M20 4H4v2h16V4zm1 10v-2l-1-5H4l-1 5v2h1v6h10v-6h4v6h2v-6h1zm-9 4H6v-4h6v4z",
 "gift":"M20 6h-2.18c.11-.31.18-.65.18-1 0-1.66-1.34-3-3-3-1.05 0-1.96.54-2.5 1.35l-.5.67-.5-.68C10.96 2.54 10.05 2 9 2 7.34 2 6 3.34 6 5c0 .35.07.69.18 1H4c-1.11 0-1.99.89-1.99 2L2 19c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-5-2c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zM9 4c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm11 15H4v-2h16v2z",
 "search":"M15.5 14h-.79l-.28-.27A6.471 6.471 0 0016 9.5 6.5 6.5 0 109.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z",
 "arrow":"M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6z",
 "gear":"M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58a.5.5 0 00.12-.64l-1.92-3.32a.5.5 0 00-.61-.22l-2.39.96a7.03 7.03 0 00-1.62-.94l-.36-2.54A.48.48 0 0013.9 2h-3.84a.48.48 0 00-.48.41l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.48.48 0 00-.61.22L2.68 8.46a.48.48 0 00.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.48.48 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.48.48 0 00-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1115.6 12 3.6 3.6 0 0112 15.6z",
}
def ic(n, cls="i"): return f'<svg xmlns="http://www.w3.org/2000/svg" class="{cls}" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="{P[n]}" /></svg>'
def rbx(path): return "browser.html?url=" + urllib.parse.quote("https://www.roblox.com" + path, safe="")

def side(icon, label, href=None, act=None, on=False):
    cls = ' class="on"' if on else ""
    if act: return f'<li><button type="button" data-act="{act}"{cls}>{ic(icon)}{label}</button></li>'
    return f'<li><a href="{href}"{cls}>{ic(icon)}{label}</a></li>'

menu = "\n".join([
 side("home","Home",act="home",on=True), side("profile","Profile",rbx("/users/profile")),
 side("msg","Messages",rbx("/my/messages")), side("friends","Friends",act="friends"),
 side("avatar","Avatar",act="avatar"), side("inv","Inventory",rbx("/users/inventory")),
 side("trade","Trade",rbx("/trades")), side("friends","Communities",rbx("/communities")),
 side("blog","Blog","https://blog.roblox.com"), side("store","Official Store","https://shop.roblox.com"),
 side("gift","Gift Cards",rbx("/giftcards")),
])

def section(sid, title, body, extra_head="", hidden=True, see_all=True):
    h = ' hidden=""' if hidden else ""
    return f'''<section id="{sid}" class="section"{h}>
<div class="section-head"><h2>{title}</h2>{extra_head}</div>
{body}
</section>'''

dialogs = open("dialogs.xhtml", encoding="utf-8").read()

# ---- sign-in dialog: roblox.com login first and embedded; the other methods stay as options ----
def reshape_signin(d):
    i = d.index('<dialog id="signin-dialog"'); j = d.index('</dialog>', i) + len('</dialog>')
    dlg = d[i:j]
    # the technical Wisp note moves to the Cookie panel
    m = re.search(r'\s*<p class="note">Roblox ties your session.*?</p>', dlg, re.S)
    note = m.group(0).strip(); dlg = dlg.replace(m.group(0), "")
    dlg = dlg.replace("Sign in to Roblox", "Log in to Roblox")
    # tabs: Password | roblox.com | Quick sign-in | Cookie
    tabs = re.search(r'<div class="tabs".*?</div>', dlg, re.S).group(0)
    def tab(name, label, on):
        sel = 'aria-selected="true"' if on else 'aria-selected="false" tabindex="-1"'
        return f'<button id="tab-{name}" class="tab" role="tab" type="button" {sel} aria-controls="panel-{name}">{label}</button>'
    new_tabs = ('<div class="tabs" role="tablist" aria-label="Sign-in method">'
        + tab("password", "Password", True) + tab("browser", "roblox.com", False)
        + tab("quick", "Quick sign-in", False) + tab("cookie", "Cookie", False) + '</div>')
    dlg = dlg.replace(tabs, new_tabs)
    # panels
    secs = {n: re.search(r'<section id="panel-%s".*?</section>' % n, dlg, re.S).group(0) for n in ("password","quick","cookie","browser")}
    for sec in secs.values(): dlg = dlg.replace(sec, "")
    browser = ('<section id="panel-browser" class="tab-panel" hidden="" role="tabpanel" aria-labelledby="tab-browser">'
        '<p class="muted">Type your Roblox username and password below, just like on roblox.com.</p>'
        '<div class="rb-login-wrap"><iframe id="rb-login-frame" title="Log in to Roblox" allow="clipboard-write; autoplay"></iframe></div>'
        '<p class="small muted">Stuck? <a id="rb-login-full" href="browser.html" target="_blank" rel="noopener noreferrer">Open the login in its own page</a>.</p>'
        '</section>')
    secs["password"] = secs["password"].replace(' hidden=""', "", 1) if 'hidden=""' in secs["password"].split(">")[0] else secs["password"]
    secs["cookie"] = secs["cookie"].replace('hidden=""', "", 1)
    if 'hidden=""' not in secs["cookie"].split(">")[0]:
        secs["cookie"] = secs["cookie"].replace('<section id="panel-cookie"', '<section id="panel-cookie" hidden=""', 1)
    secs["cookie"] = secs["cookie"].replace('<p id="cookie-note"', note.replace("<p ", '<p ', 1) + '\n<p id="cookie-note"', 1)
    dlg = dlg.replace("</div>\n", "</div>\n" + browser + secs["password"] + secs["quick"] + secs["cookie"] + "\n", 1) if False else dlg
    k = dlg.index(new_tabs) + len(new_tabs)
    dlg = dlg[:k] + "\n" + secs["password"] + "\n" + browser + "\n" + secs["quick"] + "\n" + secs["cookie"] + dlg[k:]
    return d[:i] + dlg + d[j:]

dialogs = reshape_signin(dialogs)

details = '''<dialog id="details" class="sheet game-page" aria-labelledby="details-name">
<form method="dialog" class="sheet-close"><button class="icon-btn" aria-label="Close">&#x2715;</button></form>
<div class="gp-top">
<img id="details-icon" class="details-icon" alt="" />
<div class="gp-info">
<h2 id="details-name">&#x2026;</h2>
<p id="details-creator" class="muted"></p>
<p id="details-stats" class="muted small"></p>
<div class="details-actions">
<button id="details-play" class="btn primary big" type="button">Play</button>
<button id="details-servers-btn" class="btn" type="button">Servers</button>
</div>
</div>
</div>
<div class="gp-section"><h3>Description</h3><p id="details-description" class="details-description"></p></div>
<div id="details-servers" class="servers gp-section" hidden="">
<h3>Public servers</h3>
<ul id="servers-list" class="servers-list"></ul>
<button id="servers-more" class="btn small" type="button" hidden="">More servers</button>
</div>
</dialog>'''

flinks = [("About Us","/info/about-us"),("Jobs","https://careers.roblox.com"),("Blog","https://blog.roblox.com"),("Parents","/info/parents"),
          ("Gift Cards","/giftcards"),("Help","https://en.help.roblox.com"),("Terms","/info/terms"),("Accessibility","/info/accessibility"),
          ("Privacy","/info/privacy"),("Cookie Options","/info/cookies")]
footer_links = "".join(f'<a href="{(u if u.startswith("http") else rbx(u))}">{t}</a>' for t,u in flinks)

body = f'''<div class="app">
<header class="rb-header">
<a class="rb-logo" href="./" title="Roblox"><img src="img/roblox-logo.svg" alt="Roblox" /></a>
<nav class="rb-nav" aria-label="Primary">
<a href="#charts-section">Charts</a>
<a href="{rbx('/catalog')}">Marketplace</a>
<a href="{rbx('/develop')}">Create</a>
<a href="{rbx('/upgrades/robux')}">Robux</a>
</nav>
<form id="search-form" class="rb-search" role="search" autocomplete="off">
{ic('search')}
<input id="search" type="search" placeholder="Search experiences, or paste a game link" aria-label="Search experiences or paste a game link" />
<button type="submit" tabindex="-1">Go</button>
</form>
<div class="rb-spacer"></div>
<div class="rb-right">
<div id="account" class="account"><button class="btn primary small" type="button" data-signin="">Log In</button></div>
<button id="open-settings" class="icon-btn" type="button" aria-label="Settings" title="Settings">{ic('gear')}</button>
</div>
</header>
<div class="rb-body">
<aside class="rb-side">
<div class="rb-user"><img id="side-avatar" alt="" /><span id="side-name">Log in to play</span></div>
<ul class="rb-menu">
{menu}
</ul>
<a class="rb-premium" href="{rbx('/premium/membership')}">Premium</a>
</aside>
<div id="main" class="rb-main">
<main class="page">
<h1 class="page-title">Home</h1>
<p id="notice" class="notice" hidden=""></p>
{section("friends-section", 'Friends <span id="friends-count" class="count"></span>',
  '<div id="friends" class="friends-row" aria-live="polite"></div>',
  '<div class="row"><button id="friend-requests-btn" class="link-btn" type="button">Requests <span id="friend-requests-badge" class="badge" hidden=""></span></button><button id="add-friend-btn" class="link-btn" type="button">Add friend</button></div>')}
{section("recent-section","Continue",'<div id="recent" class="grid"></div>','<button id="clear-recent" class="link-btn" type="button">Clear</button>')}
{section("results-section",'<span id="results-title">Results</span>','<div id="results" class="grid" aria-live="polite"></div>\n<div class="more"><button id="more" class="btn" type="button" hidden="">Load more</button></div>')}
{section("charts-section","Top Experiences",'<div id="chart-chips" class="chips" role="tablist" aria-label="Charts"></div>\n<div id="charts" class="grid" aria-live="polite"></div>\n<div class="more"><button id="charts-more" class="btn" type="button" hidden="">Show more</button></div>')}
</main>
<footer class="rb-footer">
<div class="links">{footer_links}</div>
<div class="meta">
<select aria-label="Language"><option>English</option></select>
<small><span id="engine-line">Engine: loading&#x2026;</span><br />&#xA9;2026 webblox. Not affiliated with or endorsed by Roblox Corporation.</small>
</div>
</footer>
</div>
</div>
<button id="chat-bar" class="chat-bar" type="button" data-act="friends">{ic('msg')}<span>Chat</span></button>
</div>
{details}
{dialogs}'''

head_common = '''<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="description" content="Play Roblox experiences in the browser." />
<title>Home - Roblox</title>
<link rel="icon" href="favicon.svg" type="image/svg+xml" />
<link rel="stylesheet" href="css/app.css" />
<link rel="stylesheet" href="css/roblox.css" />'''

html = f'''<!doctype html>
<html lang="en">
<head>
{head_common}
<script type="module" src="js/launcher.js"></script>
<script type="module" src="js/roblox-ui.js"></script>
</head>
<body>
{body}
</body>
</html>
'''
open("index.html","w",encoding="utf-8").write(html)

# ---- index.svg: same page as XHTML inside foreignObject (jsDelivr serves .svg as a document) ----
orig = open("index.orig.svg", encoding="utf-8").read()
shim = re.search(r"<script>\(function\(\)\{var NS=.*?</script>", orig, re.S).group(0)
style = re.search(r"<style><!\[CDATA\[.*?\]\]></style>", orig, re.S).group(0)
svg = f'''<?xml version="1.0" encoding="utf-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
<title>Roblox</title>
<foreignObject width="100%" height="100%">
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
{shim}
{style}
{head_common}
<script>import("./js/launcher.js"); import("./js/roblox-ui.js")</script>
</head>
<body>
{body}
</body>
</html>
</foreignObject>
</svg>
'''
open("index.svg","w",encoding="utf-8").write(svg)
minidom.parseString(svg.encode("utf-8"))   # must be well-formed XML
print("built", len(html), len(svg))
