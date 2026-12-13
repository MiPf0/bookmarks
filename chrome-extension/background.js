import { DEFAULT_SERVER_URL } from "./config.js";

async function getServerUrl() {
  const data = await chrome.storage.sync.get({ serverUrl: DEFAULT_SERVER_URL });
  return (data.serverUrl || DEFAULT_SERVER_URL).replace(/\/+$/, "");
}

function flashBadge(text, color) {
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color });
  setTimeout(() => {
    chrome.action.setBadgeText({ text: "" });
  }, 2200);
}

async function saveSingleTab(tab, closeAfter = false) {
  if (!tab || !tab.url || !tab.url.startsWith("http")) {
    flashBadge("!", "#ef4444");
    return;
  }
  const baseUrl = await getServerUrl();
  try {
    const resp = await fetch(`${baseUrl}/api/bookmarks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: tab.url,
        title: tab.title || undefined,
        favicon_url: tab.favIconUrl || undefined,
        status: "inbox",
        auto_enrich: true,
      }),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    flashBadge("✓", "#10b981");
    if (closeAfter && tab.id) {
      await chrome.tabs.remove(tab.id);
    }
  } catch (err) {
    console.error("TabVault save failed:", err);
    flashBadge("ERR", "#ef4444");
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "tabvault-save-close",
      title: "TabVault: Save & close this tab",
      contexts: ["page"],
    });
    chrome.contextMenus.create({
      id: "tabvault-save-page",
      title: "TabVault: Save page (keep open)",
      contexts: ["page"],
    });
    chrome.contextMenus.create({
      id: "tabvault-save-link",
      title: "TabVault: Save link",
      contexts: ["link"],
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "tabvault-save-close" && tab) {
    await saveSingleTab(tab, true);
  } else if (info.menuItemId === "tabvault-save-page" && tab) {
    await saveSingleTab(tab, false);
  } else if (info.menuItemId === "tabvault-save-link" && info.linkUrl) {
    await saveSingleTab(
      { url: info.linkUrl, title: info.selectionText || info.linkUrl },
      false,
    );
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "save-and-close-current") {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (active) {
      await saveSingleTab(active, true);
    }
  }
});
