"""Regenerates player/index.svg (the player as XHTML inside an SVG, like index.svg) from player/index.html.
jsDelivr sends .html as text/plain but .svg as image/svg+xml, so the SVG is what opens as a real page.
Run from this folder:  python3 build_player_svg.py"""
import re

html = open("player/index.html", encoding="utf-8").read()
body = re.search(r"<body>(.*)</body>", html, re.S).group(1).strip()
body = body.replace('href="../"', 'href="../index.svg"')
# XML wants a value on boolean attributes: hidden -> hidden=""
body = re.sub(r'(<[^>]*?\s)(hidden|disabled|checked|required)(?=[\s/>])', r'\1\2=""', body)

# the same document shim index.svg uses (head/body/documentElement + XHTML createElement)
index_svg = open("index.svg", encoding="utf-8").read()
shim = re.search(r"<script>(\(function\(\)\{var NS=.*?\}\)\(\);)</script>", index_svg, re.S).group(1)

svg = f'''<?xml version="1.0" encoding="utf-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
<title>webblox player</title>
<foreignObject width="100%" height="100%">
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
<script>{shim}</script>
<style><![CDATA[html,body{{margin:0;width:100%;height:100%}}foreignObject{{overflow:visible}}]]></style>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="dark" />
<link rel="icon" href="../favicon.svg" type="image/svg+xml" />
<link rel="stylesheet" href="player.css" />
</head>
<body>
{body}
<script>import("./boot.js")</script>
</body>
</html>
</foreignObject>
</svg>
'''
open("player/index.svg", "w", encoding="utf-8").write(svg)
print("wrote player/index.svg", len(svg), "bytes")
