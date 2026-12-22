// Shared by the popup and bundled welcome page. No page input leaves this UI.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const langs = ["en","ja","ko","zh_CN","zh_TW","es","pt_BR","fr","de","it","ru","hi","id","vi","th","tr","ar","nl","pl","uk"];
  const languageKey = "forceLang";
  const simple = { "gemini-service-toggle":"geminiEnabled", "notebook-service-toggle":"notebookEnabled", "chat-service-toggle":"googleChatEnabled" };
  const optional = {
    "enterprise-service-toggle": { service:"enterprise", origin:"https://enterprise.gemini.google.com/*", keys:["geminiEnterpriseEnabled"] },
    "flow-service-toggle": { service:"flow", origin:"https://flow.google.com/*", keys:["flowEnabled","flowCurrentEnabled"], shiftOnly:true, denied:"flowAccessDenied" },
    "google-ai-mode-toggle": { service:"ai", origin:"https://www.google.com/*", keys:["googleAiModeEnabled"], denied:"googleAiModeDenied" }
  };
  const defaults = { enabled:true, mode:"shift", ...Object.fromEntries(Object.values(simple).map(key => [key,true])),
    ...Object.fromEntries(Object.values(optional).flatMap(item => item.keys.map(key => [key,false]))) };
  let stored = defaults, messages = {}, language = "en", mac = false;
  let languageRevision = 0, refreshRevision = 0, composing = false, ended = -Infinity, ready = false, lastPracticeMode;
  const busy = new Set();
  const enabled = value => value !== false && value !== "false";
  const modeKeys = {shift:"modeShift",ctrl:"modeCtrl",cmd:"modeCmd",both:"modeBoth",combo:"modeCombo",shiftCmd:"modeShiftCmd"};
  const labels = {shift:["Shift+Enter"],ctrl:["Ctrl+Enter"],cmd:["Cmd+Enter"],
    both:["Shift+Enter","Ctrl+Enter"],combo:["Shift+Ctrl+Enter"],shiftCmd:["Shift+Cmd+Enter"]};
  const get = key => messages[key]?.message || chrome.i18n.getMessage(key);
  const current = () => Object.hasOwn(modeKeys, stored.mode) && (mac || !["cmd","shiftCmd"].includes(stored.mode)) ? stored.mode : "shift";
  const modeList = () => mac ? ["shift","ctrl","cmd","both","combo","shiftCmd"] : ["shift","ctrl","both","combo"];
  const keysFor = mode => mac && mode === "both" ? [...labels.both,"Cmd+Enter"] : labels[mode];
  const announce = (element, key) => {
    if (!element) return;
    if (key) element.dataset.message = key;
    else delete element.dataset.message;
    element.textContent = key ? get(key) : "";
  };
  function browserLanguage() {
    const ui = (chrome.i18n.getUILanguage?.() || "en").replaceAll("-", "_").toLowerCase();
    return langs.find(code => code.toLowerCase() === ui) ||
      (ui.startsWith("zh") ? (/hant|tw|hk|mo/.test(ui) ? "zh_TW" : "zh_CN") :
        ui.startsWith("pt") ? "pt_BR" : langs.find(code => code.toLowerCase() === ui.split("_")[0])) || "en";
  }
  async function translate() {
    const revision = ++languageRevision;
    const preferred = localStorage.getItem(languageKey);
    const forced = langs.includes(preferred) ? preferred : "";
    const chosen = forced || browserLanguage();
    let bundle;
    try {
      const response = await fetch(chrome.runtime.getURL("_locales/" + chosen + "/messages.json"));
      if (response.ok) bundle = await response.json();
    } catch { /* Chrome's built-in localization remains available. */ }
    if (revision !== languageRevision) return;
    language = chosen;
    messages = bundle || {};
    document.documentElement.lang = chosen.replaceAll("_", "-");
    document.documentElement.dir = chosen === "ar" ? "rtl" : "ltr";
    document.querySelectorAll("[data-i18n]").forEach(el => { const value = get(el.dataset.i18n); if (value) el.textContent = value; });
    const thanks = $("welcome-thanks");
    if (chosen === "ja" && typeof thanks?.textContent === "string") {
      const value = thanks.textContent, split = value.indexOf("。");
      if (split >= 0 && split < value.length - 1) thanks.replaceChildren(value.slice(0,split+1),document.createElement("br"),value.slice(split+1).trimStart());
    }
    const emphasis = $("welcome-feature-a"), prefix = $("welcome-feature-prefix");
    if (prefix && typeof emphasis?.textContent === "string") {
      prefix.textContent = "";
      const text = emphasis.textContent;
      const end = chosen === "ja" && text.lastIndexOf("改行");
      if (end > 0) { prefix.textContent = text.slice(0,end); emphasis.textContent = text.slice(end); }
    }
    document.querySelectorAll("[data-i18n-placeholder]").forEach(el => { el.placeholder = get(el.dataset.i18nPlaceholder); });
    document.querySelectorAll("[data-i18n-label]").forEach(el => { el.setAttribute("aria-label", get(el.dataset.i18nLabel)); });
    document.querySelectorAll("[data-message]").forEach(el => { el.textContent = get(el.dataset.message); });
    const selector = $("language-select");
    if (selector) { selector.value = forced || "auto"; selector.options[0].textContent = get("languageAuto"); }
    document.title = get("appNameShort") || "Gemini Enter Key Control";
    const landing = "https://www.ori-marusin.com/" + (language === "ja" ? "" : "en/") + "extensions";
    const edge = /(?:^|\s)Edg\//.test(navigator.userAgent);
    const rating = edge ? "https://microsoftedge.microsoft.com/addons/detail/hjcjkabbaeehomfafjdmffckeebecfai" :
      "https://chromewebstore.google.com/detail/gemini-enter-key-control/fndfibaagpmeokoiaofhbdingmncimmi";
    document.querySelectorAll("[data-link]").forEach(el => {
      el.href = { landing, rating, guide:chrome.runtime.getURL("welcome.html") }[el.dataset.link];
    });
    if ($("app-version")) $("app-version").textContent = "v" + chrome.runtime.getManifest().version;
    if ($("os")) $("os").textContent = mac ? "Mac" : "Windows";
    renderMode();
  }
  function renderMode() {
    const mode = current(), options = $("mode-options"), select = $("key");
    if (mode !== lastPracticeMode) { lastPracticeMode = mode; announce($("feedback"),"welcomePractice"); }
    const label = item => get(mac && item === "both" ? "modeBothMac" : modeKeys[item]);
    if (options) {
      if (!options.children.length || options.children.length !== modeList().length) {
        options.replaceChildren(...modeList().map(item => {
          const field = document.createElement("label"), input = document.createElement("input"), span = document.createElement("span");
          input.type = "radio"; input.name = "mode"; input.value = item; span.dir = "ltr";
          field.append(input, " ", span); return field;
        }));
      }
      for (const el of options.children) {
        const input = el.firstElementChild;
        input.checked = input.value === mode; input.disabled = !ready || busy.has("mode"); el.lastElementChild.textContent = label(input.value);
      }
    }
    if (select) {
      const existing = [...select.options].map(el => el.value).join(",");
      if (existing !== modeList().join(",")) select.replaceChildren(...modeList().map(item => new Option(label(item),item)));
      for (const opt of select.options) opt.textContent = label(opt.value);
      select.value = mode; select.disabled = !ready || busy.has("mode");
    }
    if ($("keys")) $("keys").replaceChildren(...keysFor(mode).map(value => {
      const item = document.createElement("kbd"); item.dir = "ltr"; item.textContent = value; return item;
    }));
    const note = $("flow-mode-note");
    if (note) note.hidden = mode === "shift";
    const row = $("flow-service-row");
    if (row) { row.classList.toggle("service-unavailable", mode !== "shift"); row.classList.toggle("muted", mode !== "shift"); row.setAttribute("aria-disabled", String(mode !== "shift")); }
  }
  async function refresh() {
    const tick = ++refreshRevision;
    try {
      const [values, ...permissions] = await Promise.all([chrome.storage.local.get(defaults),
        ...Object.values(optional).map(item => chrome.permissions.contains({ origins:[item.origin] }))]);
      if (tick !== refreshRevision) return;
      stored = values; ready = true;
      renderMode();
      if ($("toggle")) { $("toggle").checked = enabled(stored.enabled); $("toggle").disabled = busy.has("enabled"); }
      if ($("global-off")) $("global-off").hidden = enabled(stored.enabled);
      for (const [id,key] of Object.entries(simple)) if ($(id)) {
        $(id).checked = enabled(stored[key]); $(id).disabled = busy.has(id);
      }
      Object.entries(optional).forEach(([id,item], index) => {
        if (!$(id)) return;
        $(id).checked = permissions[index] && item.keys.every(key => stored[key] === true);
        $(id).disabled = busy.has(id) || (item.shiftOnly && current() !== "shift");
      });
    } catch { if (tick === refreshRevision) announce($("service-status"), "serviceError"); }
  }
  async function save(field, value, control = field) {
    if (!ready || busy.has(control)) return;
    busy.add(control);
    if ($(control)) $(control).disabled = true;
    renderMode();
    try { await chrome.storage.local.set({ [field]:value }); announce($("service-status"), ""); }
    catch { announce($("service-status"), "serviceError"); }
    finally { busy.delete(control); await refresh(); }
  }
  function bindOptional() {
    for (const [id,item] of Object.entries(optional)) $(id)?.addEventListener("click", async event => {
      if (!ready || busy.has(id) || (item.shiftOnly && current() !== "shift")) { void refresh(); return; }
      const wanted = event.currentTarget.checked;
      const status = id === "google-ai-mode-toggle" ? ($("google-ai-mode-status") || $("service-status")) : $("service-status");
      busy.add(id); $(id).disabled = true; announce(status, "");
      try {
        // Permission APIs must run directly from the initiating click.
        if (wanted && !await chrome.permissions.request({ origins:[item.origin] })) {
          await chrome.storage.local.set(Object.fromEntries(item.keys.map(key => [key,false])));
          announce(status,item.denied || "permissionDenied"); return;
        }
        if (wanted) await chrome.storage.local.set(Object.fromEntries(item.keys.map(key => [key,true])));
        const result = await chrome.runtime.sendMessage({ type:"gec-" + item.service + "-" + (wanted ? "sync" : "disable") });
        if (!result?.ok) throw new Error("Service settings could not be applied");
      } catch {
        if (wanted) {
          await chrome.storage.local.set(Object.fromEntries(item.keys.map(key => [key,false]))).catch(() => {});
          await chrome.runtime.sendMessage({ type:"gec-" + item.service + "-disable" }).catch(() => {});
        }
        announce(status, id === "google-ai-mode-toggle" ? "googleAiModeError" : "serviceError");
      } finally { busy.delete(id); await refresh(); }
    });
  }
  function practice() {
    const demo = $("demo"); if (!demo) return;
    const status = $("feedback");
    demo.addEventListener("compositionstart", () => { composing = true; });
    demo.addEventListener("compositionend", () => { composing = false; ended = performance.now(); });
    demo.addEventListener("blur", () => { if (composing) { composing = false; ended = performance.now(); } });
    demo.addEventListener("keydown", event => {
      if (event.key !== "Enter" || !event.isTrusted || !ready || composing || event.isComposing || event.keyCode === 229 || performance.now() - ended < 80) return;
      const modifiers = [event.shiftKey && "Shift",event.ctrlKey && "Ctrl",event.metaKey && "Cmd",event.altKey && "Alt"].filter(Boolean);
      if (!modifiers.length) { announce(status,"welcomeNewLineOkay"); return; }
      event.preventDefault();
      if (!event.repeat) announce(status, keysFor(current()).includes([...modifiers,"Enter"].join("+")) ? "welcomeMatched" : "welcomeWrongKey");
    });
  }
  $("toggle")?.addEventListener("change", e => void save("enabled", e.target.checked,"toggle"));
  $("mode-options")?.addEventListener("change", e => { if (e.target.checked && modeList().includes(e.target.value)) void save("mode",e.target.value); });
  $("key")?.addEventListener("change", e => { if (modeList().includes(e.target.value)) void save("mode",e.target.value); });
  $("language-select")?.addEventListener("change", e => {
    if (langs.includes(e.target.value)) localStorage.setItem(languageKey,e.target.value);
    else localStorage.removeItem(languageKey);
    void translate();
  });
  for (const [id,key] of Object.entries(simple)) $(id)?.addEventListener("change", e => void save(key,e.target.checked,id));
  bindOptional();
  practice();
  window.addEventListener("storage", e => { if (e.key === languageKey) void translate(); });
  chrome.storage.onChanged.addListener((changes, area) => { if (area === "local" && Object.keys(changes).some(key => Object.hasOwn(defaults,key))) void refresh(); });
  chrome.permissions.onAdded.addListener(() => void refresh());
  chrome.permissions.onRemoved.addListener(() => void refresh());
  (async () => {
    let os;
    try { os = (await chrome.runtime.getPlatformInfo()).os; } catch { /* User agent fallback. */ }
    mac = os ? os === "mac" : /Mac/i.test(navigator.userAgentData?.platform || navigator.platform);
    await Promise.all([translate(),refresh()]);
    document.documentElement.dataset.settingsReady = String(ready);
  })();
})();
