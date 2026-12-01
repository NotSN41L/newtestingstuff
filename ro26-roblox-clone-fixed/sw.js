// Root service worker.
//  1. Routes the sign-in browser's proxied pages (Scramjet, under ~/sj/) to their controller.
//     controller.sw.js only exports shouldRoute()/route(); it does not listen to fetch itself,
//     so without this listener every ~/sj/ request fell through to the host and came back 404.
//  2. Serves this site's own pages as HTML on hosts that send .html as text/plain (jsDelivr).
//     Navigations in an iframe are covered too, because the sign-in browser is embedded in the
//     sign-in dialog.
importScripts("controller/controller.sw.js");

self.addEventListener("fetch", (event) => {
	const sj = self.$scramjetController;
	if (sj && sj.shouldRoute(event)) event.respondWith(sj.route(event));
});

const HTML = /\.html?$/i;

function documentUrl(req) {
	let url;
	try {
		url = new URL(req.url);
	} catch {
		return null;
	}
	if (url.pathname.endsWith("/")) url.pathname += "index.html";
	return HTML.test(url.pathname) ? url : null;
}

function asDocument(res) {
	if (!res || !res.ok || /^text\/html\b/i.test(res.headers.get("content-type") || "")) return res;
	const headers = new Headers(res.headers);
	headers.set("Content-Type", "text/html; charset=utf-8");
	headers.delete("content-encoding");
	headers.delete("content-length");
	return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

self.addEventListener("fetch", (event) => {
	const req = event.request;
	if (req.mode !== "navigate") return;
	let path;
	try {
		path = new URL(req.url).pathname;
	} catch {
		return;
	}
	if (path.includes("/~/sj/")) return; // proxied pages belong to the controller
	const url = documentUrl(req);
	if (!url) return;
	event.respondWith((url.href === req.url ? fetch(req) : fetch(url.href, { credentials: "same-origin" })).then(asDocument));
});
