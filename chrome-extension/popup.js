import { DEFAULT_SERVER_URL } from "./config.js";

const $ = (id) => document.getElementById(id);

let serverUrl = DEFAULT_SERVER_URL;
let activeTab = null;
let windowTabs = [];

async function loadServerUrl() {
  const data = await chrome.storage.sync.get({ serverUrl: DEFAULT_SERVER_URL });
  serverUrl = (data.serverUrl || DEFAULT_SERVER_URL).replace(/\/+$/, "");
  $("server-url-input").value = serverUrl;
}

function showBanner(elId, text, ok = true) {
  const el = $(elId);
  el.textContent = text;
  el.className = `banner ${ok ? "ok" : "err"}`;
}

function updateSelectedCount() {
  const checked = document.querySelectorAll(".tab-check:checked").length;
  $("selected-count").textContent = String(checked);
  $("stash-selected-btn").disabled = checked === 0;
}

async function checkHealthAndCategories() {
  const statusEl = $("connection-status");
  try {
    const [healthRes, catsRes] = await Promise.all([
      fetch(`${serverUrl}/api/health`),
      fetch(`${serverUrl}/api/categories`),
    ]);
    if (!healthRes.ok) throw new Error(`HTTP ${healthRes.status}`);
    const health = await healthRes.json();
    statusEl.textContent = `Connected · ${health.bookmarks_count} saved`;
    statusEl.className = "brand-sub ok";

    if (catsRes.ok) {
      const cats = await catsRes.json();
      const select = $("category-select");
      select.innerHTML = '<option value="">✨ Let AI categorize</option>';
      for (const cat of cats) {
        if (cat.slug === "uncategorized") continue;
        const opt = document.createElement("option");
        opt.value = String(cat.id);
        opt.textContent = cat.name;
        select.appendChild(opt);
      }
    }
    return health;
  } catch (err) {
    statusEl.textContent = "Server unreachable (check ⚙)";
    statusEl.className = "brand-sub err";
    return null;
  }
}

async function loadTabs() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  activeTab = tabs.find((t) => t.active) || null;

  if (activeTab && activeTab.url && activeTab.url.startsWith("http")) {
    $("current-title").textContent = activeTab.title || activeTab.url;
    $("current-url").textContent = new URL(activeTab.url).hostname;
    if (activeTab.favIconUrl) {
      $("current-favicon").src = activeTab.favIconUrl;
    }
  } else {
    $("current-title").textContent = "Not a web page";
    $("current-url").textContent = activeTab?.url || "";
    $("save-close-btn").disabled = true;
    $("save-keep-btn").disabled = true;
  }

  windowTabs = tabs.filter((t) => t.url && t.url.startsWith("http"));
  $("tab-count").textContent = String(windowTabs.length);

  const list = $("tabs-list");
  list.innerHTML = "";
  for (const tab of windowTabs) {
    const label = document.createElement("label");
    label.className = "tab-row";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.className = "tab-check";
    cb.dataset.tabId = String(tab.id);
    cb.checked = !tab.pinned;
    cb.addEventListener("change", updateSelectedCount);

    const img = document.createElement("img");
    img.src =
      tab.favIconUrl ||
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(tab.url).hostname)}&sz=32`;
    img.alt = "";

    const title = document.createElement("span");
    title.className = "tab-row-title";
    title.textContent = tab.title || tab.url;

    label.appendChild(cb);
    label.appendChild(img);
    label.appendChild(title);

    if (tab.pinned) {
      const pill = document.createElement("span");
      pill.className = "pin-pill";
      pill.textContent = "pinned";
      label.appendChild(pill);
    }

    list.appendChild(label);
  }
  updateSelectedCount();
}

async function saveCurrent(closeAfter) {
  if (!activeTab || !activeTab.url) return;
  $("save-close-btn").disabled = true;
  $("save-keep-btn").disabled = true;

  const catVal = $("category-select").value;
  const notes = $("note-input").value.trim();

  try {
    const resp = await fetch(`${serverUrl}/api/bookmarks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: activeTab.url,
        title: activeTab.title || undefined,
        favicon_url: activeTab.favIconUrl || undefined,
        category_id: catVal ? Number(catVal) : null,
        notes,
        status: "inbox",
        auto_enrich: true,
      }),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    showBanner(
      "status-banner",
      data.already_existed ? "Already in TabVault (moved to top)!" : "Saved! AI is categorizing…",
      true,
    );
    if (closeAfter && activeTab.id) {
      await chrome.tabs.remove(activeTab.id);
      window.close();
    } else {
      $("save-close-btn").disabled = false;
      $("save-keep-btn").disabled = false;
    }
  } catch (err) {
    showBanner("status-banner", `Save failed: ${err.message}`, false);
    $("save-close-btn").disabled = false;
    $("save-keep-btn").disabled = false;
  }
}

async function stashSelectedTabs() {
  const checkedBoxes = Array.from(document.querySelectorAll(".tab-check:checked"));
  const selectedIds = new Set(checkedBoxes.map((el) => Number(el.dataset.tabId)));
  const tabsToSave = windowTabs.filter((t) => selectedIds.has(t.id));
  if (tabsToSave.length === 0) return;

  $("stash-selected-btn").disabled = true;
  const catVal = $("category-select").value;
  const sessionName = $("session-name-input").value.trim();
  const notes = $("note-input").value.trim();
  const closeAfter = $("close-after-stash").checked;

  try {
    const resp = await fetch(`${serverUrl}/api/bookmarks/batch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tabs: tabsToSave.map((t) => ({
          url: t.url,
          title: t.title || undefined,
          favicon_url: t.favIconUrl || undefined,
        })),
        session_name: sessionName || undefined,
        source: "chrome-extension",
        category_id: catVal ? Number(catVal) : null,
        notes,
        status: "inbox",
        auto_enrich: true,
      }),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();

    if (closeAfter) {
      const allWindowTabs = await chrome.tabs.query({ currentWindow: true });
      const idsToClose = tabsToSave.map((t) => t.id).filter(Boolean);
      // If we are about to close every tab in the window, open TabVault so the window stays alive.
      if (idsToClose.length >= allWindowTabs.length) {
        await chrome.tabs.create({ url: serverUrl });
      }
      await chrome.tabs.remove(idsToClose);
      window.close();
    } else {
      showBanner(
        "status-banner",
        `Stashed ${data.created_count} new tabs (${data.duplicate_count} already saved). AI enriching!`,
        true,
      );
      $("stash-selected-btn").disabled = false;
    }
  } catch (err) {
    showBanner("status-banner", `Stash failed: ${err.message}`, false);
    $("stash-selected-btn").disabled = false;
  }
}

// Event bindings
$("open-app-btn").addEventListener("click", () => {
  chrome.tabs.create({ url: serverUrl });
});

$("settings-btn").addEventListener("click", () => {
  $("main-view").classList.toggle("hidden");
  $("settings-view").classList.toggle("hidden");
});

$("back-btn").addEventListener("click", () => {
  $("settings-view").classList.add("hidden");
  $("main-view").classList.remove("hidden");
});

$("save-settings-btn").addEventListener("click", async () => {
  const val = $("server-url-input").value.trim().replace(/\/+$/, "");
  if (!val) return;
  await chrome.storage.sync.set({ serverUrl: val });
  serverUrl = val;
  const health = await checkHealthAndCategories();
  if (health) {
    showBanner(
      "settings-status",
      `Connected! ${health.bookmarks_count} bookmarks · AI: ${
        health.ai_providers.length ? health.ai_providers.join(", ") : "heuristic"
      }`,
      true,
    );
  } else {
    showBanner("settings-status", "Could not reach server. Check URL & Tailscale.", false);
  }
});

$("save-close-btn").addEventListener("click", () => saveCurrent(true));
$("save-keep-btn").addEventListener("click", () => saveCurrent(false));
$("stash-selected-btn").addEventListener("click", stashSelectedTabs);

$("select-all-btn").addEventListener("click", () => {
  document.querySelectorAll(".tab-check").forEach((el) => {
    el.checked = true;
  });
  updateSelectedCount();
});

$("select-none-btn").addEventListener("click", () => {
  document.querySelectorAll(".tab-check").forEach((el) => {
    el.checked = false;
  });
  updateSelectedCount();
});

$("select-unpinned-btn").addEventListener("click", () => {
  document.querySelectorAll(".tab-check").forEach((el) => {
    const tab = windowTabs.find((t) => String(t.id) === el.dataset.tabId);
    el.checked = Boolean(tab && !tab.pinned);
  });
  updateSelectedCount();
});

// Boot
(async () => {
  await loadServerUrl();
  await Promise.all([loadTabs(), checkHealthAndCategories()]);
})();
