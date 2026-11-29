/* Roblox-home skin for the launcher.
 *
 * The launcher's markup comes from the site's own host.js, which cannot be edited
 * on disk (it is proxied). This runs after it and adds the few pieces the
 * reference layout has that the launcher's DOM does not:
 *
 *   brand text        "WeBlox"  -> "Roblox"
 *   top strip         Charts / Marketplace / Create / Robux + Download button
 *   left rail         account card with name and an "Unchecked" pill
 *   feed              a large "Home" heading
 *
 * Everything the launcher itself owns (search, nav buttons, dialogs, account menu)
 * is left alone and keeps working. Re-applies if the launcher re-renders.
 */

(function () {
  "use strict";

  var TOP_LINKS = [
    ["Charts", "https://www.roblox.com/charts"],
    ["Marketplace", "https://www.roblox.com/catalog"],
    ["Create", "https://create.roblox.com/"],
    ["Robux", "https://www.roblox.com/upgrades/robux"],
  ];

  // Rail entries the launcher has no page for. They are real roblox.com links, not
  // dead buttons, and open in a new tab so the launcher keeps its state.
  var RAIL_LINKS = [
    ["Profile", "fa-user", "https://www.roblox.com/users/profile"],
    ["Roblox Plus", "fa-crown", "https://www.roblox.com/plus"],
    ["Messages", "fa-comment-dots", "https://www.roblox.com/my/messages"],
    ["Avatar", "fa-shirt", "https://www.roblox.com/my/avatar"],
    ["Inventory", "fa-cube", "https://www.roblox.com/my/inventory"],
    ["Sandbox", "fa-cubes", "https://www.roblox.com/games"],
    ["Trade", "fa-right-left", "https://www.roblox.com/trades"],
    ["Communities", "fa-people-group", "https://www.roblox.com/communities"],
    ["Themes", "fa-palette", "https://www.roblox.com/my/account"],
    ["Newsroom", "fa-newspaper", "https://about.roblox.com/newsroom"],
  ];

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function signedInName(home) {
    var button = home.querySelector(".account-button");
    if (!button) return null;
    var text = (button.textContent || "").replace(/\s+/g, " ").trim();
    if (!text || /sign in|log in/i.test(text)) return null;
    return text;
  }

  function apply() {
    var home = document.querySelector(".home");
    if (!home) return;

    // Brand: this mirror is the Roblox site, so the name says so.
    var brand = home.querySelector(".brand");
    if (brand) {
      var label = brand.querySelector("span");
      if (label && label.textContent !== "Roblox") label.textContent = "Roblox";
      if (brand.getAttribute("aria-label") !== "Roblox home") brand.setAttribute("aria-label", "Roblox home");
    }

    var top = home.querySelector(".top");

    if (top && !top.querySelector(".top-links")) {
      var links = el("nav", "top-links");
      links.setAttribute("aria-label", "Roblox sites");
      TOP_LINKS.forEach(function (entry) {
        var a = el("a", "top-link", entry[0]);
        a.href = entry[1];
        a.target = "_blank";
        a.rel = "noreferrer";
        links.append(a);
      });
      var before = top.querySelector(".search") || top.querySelector(".currency-balance");
      if (before) top.insertBefore(links, before);
      else top.append(links);
    }

    var sidebar = home.querySelector(".sidebar");
    if (sidebar && !sidebar.querySelector(".side-user")) {
      var card = el("div", "side-user");
      card.append(el("span", "side-avatar"));
      var name = signedInName(home);
      card.append(el("span", "side-username", name || "Not signed in"));
      card.append(el("span", "side-pill", "Unchecked"));
      sidebar.prepend(card);
    } else if (sidebar) {
      // Keep the name in step with sign-in / sign-out without re-rendering it.
      var shown = sidebar.querySelector(".side-username");
      var current = signedInName(home);
      var want = current || "Not signed in";
      if (shown && shown.textContent !== want) shown.textContent = want;
    }

    // Font Awesome free has no fa-magnifying-glass-user, so that nav row renders
    // with a gap where its icon should be.
    var peopleIcon = home.querySelector('.nav-button[data-page="people"] i');
    if (peopleIcon && peopleIcon.className.indexOf("fa-magnifying-glass-two") === -1) {
      peopleIcon.className = "fa-solid fa-magnifying-glass";
    }

    var nav = home.querySelector(".site-nav");

    // The launcher ships a "Continue" shortcut hidden (inline display:none); it
    // scrolls the feed to the row of recently played games. Put it back at the top.
    var continueButton = home.querySelector(".sidebar-shortcut");
    if (continueButton && nav) {
      if (continueButton.style.display === "none") continueButton.style.display = "";
      if (nav.firstElementChild !== continueButton) nav.prepend(continueButton);
    }

    if (nav && !nav.querySelector(".nav-external")) {
      RAIL_LINKS.forEach(function (entry) {
        var a = el("a", "nav-button nav-external");
        a.href = entry[2];
        a.target = "_blank";
        a.rel = "noreferrer";
        var icon = el("i", "fa-solid " + entry[1]);
        icon.setAttribute("aria-hidden", "true");
        a.append(icon, document.createTextNode(entry[0]));
        nav.append(a);
      });
    }

    var feed = home.querySelector(".feed");
    if (feed && !feed.querySelector(".page-title")) {
      feed.prepend(el("h1", "page-title", "Home"));
    }

    if (feed && !feed.querySelector(".home-rail")) {
      var rail = el("aside", "home-rail");
      rail.setAttribute("aria-label", "Your Most Played");

      var most = el("section", "rail-card");
      var mostHead = el("header", "rail-head");
      mostHead.append(el("h2", null, "Your Most Played"), el("span", "rail-range", "Past 30 Days"));
      most.append(mostHead, el("p", "rail-empty", "Games you play will show up here."));

      rail.append(most);
      feed.append(rail);
    }
  }

  apply();

  var pending = false;
  var observer = new MutationObserver(function () {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () {
      pending = false;
      apply();
    });
  });

  function start() {
    if (!document.body) return;
    observer.observe(document.body, { childList: true, subtree: true });
    apply();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
