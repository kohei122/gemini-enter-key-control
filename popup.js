// Popup-only integration for the existing required-host behavior.
(() => {
  "use strict";
  function isNotebookHost(hostname) {
    return hostname === "notebook.google.com" || hostname === "notebooklm.google.com";
  }
  function isGoogleChatHost(hostname) {
    return hostname === "chat.google.com";
  }
  function isGoogleFlowUrl(url) {
    try {
      const p = new URL(url);
      return p.protocol === "https:" && p.hostname === "labs.google" && p.pathname.includes("/tools/flow/");
    } catch { return false; }
  }
  function isTargetTabUrl(url) {
    try {
      const p = new URL(url);
      return p.protocol === "https:" &&
        (p.hostname === "gemini.google.com" || isNotebookHost(p.hostname) || isGoogleChatHost(p.hostname) || isGoogleFlowUrl(url));
    } catch { return false; }
  }
  function shouldShowFlowShortcutNotice(url,isMac) {
    return isMac && isGoogleFlowUrl(url);
  }
  chrome.tabs.query({ active:true,currentWindow:true }, tabs => {
    if (chrome.runtime.lastError) return;
    const tab = tabs[0];
    if (!Number.isInteger(tab?.id) || !isTargetTabUrl(tab.url)) return;
    if (isGoogleFlowUrl(tab.url)) {
      chrome.runtime.getPlatformInfo().then(info => {
        document.getElementById("flow-shortcut-notice").hidden = !shouldShowFlowShortcutNotice(tab.url,info.os === "mac");
      }).catch(() => {});
    }
    chrome.scripting.executeScript({ target:{tabId:tab.id},files:["content_script.js"] }).catch(() => {});
  });
})();
