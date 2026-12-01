// Page chrome for the Roblox-style layout. All game, sign-in, friends and avatar logic lives in
// launcher.js; this only wires the sidebar, chat bar and header to the elements it already drives.
const $ = (id) => document.getElementById(id);
const clickId = (id) => $(id)?.click();
const signedIn = () => !!$("signout") && !$("signout").hidden;

function needSignIn(fn) {
	return () => (signedIn() ? fn() : document.querySelector("[data-signin]")?.click());
}

const actions = {
	home: () => $("main")?.scrollTo({ top: 0, behavior: "smooth" }),
	friends: needSignIn(() => clickId("friend-requests-btn")),
	avatar: needSignIn(() => clickId("edit-avatar")),
	settings: () => clickId("open-settings"),
};
for (const el of document.querySelectorAll("[data-act]")) {
	el.addEventListener("click", (e) => {
		e.preventDefault();
		actions[el.dataset.act]?.();
	});
}

// Search: bring the results into view.
$("search-form")?.addEventListener("submit", () => {
	setTimeout(() => $("results-section")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
});

// Sidebar user block mirrors the account chip launcher.js draws in the header.
const box = $("account");
function syncUser() {
	const chip = box?.querySelector(".user-chip");
	const img = $("side-avatar");
	const name = $("side-name");
	if (!chip) {
		name.textContent = "Log in to play";
		img.removeAttribute("src");
		return;
	}
	name.textContent = chip.querySelector("span")?.textContent || "";
	const src = chip.querySelector("img")?.getAttribute("src");
	if (src) img.src = src;
}
if (box) {
	new MutationObserver(syncUser).observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
	syncUser();
}

// ---- sign-in dialog: the Password tab is the default; the roblox.com login lives inside the dialog as the second tab ----------
const dlg = $("signin-dialog");
const loginFrame = $("rb-login-frame");
const loginPanel = $("panel-browser");
const loginSrc = () => new URL(`browser.html?embed=1&url=${encodeURIComponent("https://www.roblox.com/login")}`, location.href).href;

// Load the login only while it is showing, so nothing runs in the background otherwise.
function syncLogin() {
	const showing = dlg.open && !loginPanel.hidden;
	if (showing && !loginFrame.dataset.on) {
		loginFrame.dataset.on = "1";
		loginFrame.src = loginSrc();
	} else if (!showing && loginFrame.dataset.on) {
		delete loginFrame.dataset.on;
		loginFrame.src = "about:blank";
	}
}
// Whatever opens the dialog, start on the Password tab (change DEFAULT_TAB to "browser" for the embedded roblox.com login).
const DEFAULT_TAB = "password";
new MutationObserver(() => {
	if (dlg.open) { $("tab-" + DEFAULT_TAB).click(); if (DEFAULT_TAB === "password") $("pw-user")?.focus(); }
	syncLogin();
}).observe(dlg, { attributes: true, attributeFilter: ["open"] });
new MutationObserver(syncLogin).observe(loginPanel, { attributes: true, attributeFilter: ["hidden"] });

// Logged in inside the frame: launcher.js notices the new session and draws the account chip.
// Close the dialog then, so the person lands back on Home signed in.
if (box) {
	new MutationObserver(() => {
		if (dlg.open && box.querySelector(".user-chip")) dlg.close();
	}).observe(box, { childList: true, subtree: true });
}
