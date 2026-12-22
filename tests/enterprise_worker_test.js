const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = name => fs.readFileSync(path.resolve(__dirname, "..", name), "utf8");
const signal = () => {
  const listeners = [];
  return { addListener: fn => listeners.push(fn), emit: (...args) => listeners.map(fn => fn(...args)) };
};
const host = "https://enterprise.gemini.google.com";
const origin = host + "/*";
const key = "geminiEnterpriseEnabled";
const registration = "gemini-enterprise";
const url = file => "chrome-extension://test/" + file;
const popup = { id: "test", url: url("popup.html") };
const welcome = { id: "test", url: url("welcome.html"), tab: { id: 3 }, frameId: 0 };
const page = { id: "test", url: host + "/cid/demo/sessions/test", tab: { id: 5 }, frameId: 0 };

async function run() {
  const manifest = JSON.parse(read("manifest.json"));
  assert.equal(manifest.version, "1.7.0");
  assert.deepEqual(manifest.permissions, ["storage", "activeTab", "scripting"]);
  assert.deepEqual(manifest.optional_host_permissions,
    ["https://www.google.com/*", "https://flow.google.com/*", origin]);
  assert(!manifest.host_permissions);
  assert(!manifest.content_scripts.some(script => script.matches.includes(origin)));

  const grants = new Set(), scripts = new Map(), activeTabs = [], injection = [], calls = [], pageTabs = [5, 6];
  const stored = { enabled: false, mode: "ctrl" };
  let chrome, context;
  function start() {
    chrome = {
      storage: {
        local: { get: async defaults => ({ ...defaults, ...stored }), set: async values => Object.assign(stored, values) },
        onChanged: signal()
      },
      permissions: {
        request: () => { throw Error("Worker must not request host permissions"); },
        contains: async ({ origins }) => grants.has(origins[0]),
        remove: async ({ origins }) => {
          calls.push(["remove", origins[0]]);
          const removed = grants.delete(origins[0]);
          if (removed) chrome.permissions.onRemoved.emit({ origins: [...origins] });
          return removed;
        },
        onAdded: signal(), onRemoved: signal()
      },
      scripting: {
        getRegisteredContentScripts: async ({ ids }) => ids.filter(id => scripts.has(id)).map(id => scripts.get(id)),
        registerContentScripts: async values => values.forEach(value => {
          assert(!scripts.has(value.id)); scripts.set(value.id, value);
        }),
        updateContentScripts: async values => values.forEach(value => scripts.set(value.id, value)),
        unregisterContentScripts: async ({ ids }) => ids.forEach(id => scripts.delete(id)),
        executeScript: async args => injection.push(args)
      },
      tabs: {
        query: async filter => !filter.url ? pageTabs.map(id => ({ id })) :
          filter.url[0] === origin ? [{ id: 5 }] : [],
        sendMessage: async (id, details) => calls.push([id, details.type]),
        create: async details => activeTabs.push(details.url)
      },
      runtime: {
        id: "test", getURL: url, getPlatformInfo: async () => ({ os: "mac" }),
        onInstalled: signal(), onStartup: signal(), onMessage: signal()
      }
    };
    context = vm.createContext({ chrome, URL });
    vm.runInContext(read("service_worker.js"), context);
  }
  const drain = () => vm.runInContext("queue", context);
  const msg = (operation, sender = popup) => new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("No response to " + operation)), 1000);
    chrome.runtime.onMessage.emit({ type: "gec-enterprise-" + operation }, sender, result => {
      clearTimeout(timeout);
      resolve(result);
    });
  });
  const silent = (operation, sender) => {
    const before = calls.length;
    const attempted = chrome.runtime.onMessage.emit({ type: "gec-enterprise-" + operation }, sender, () => {
      throw Error("Unexpected response for " + sender.url);
    });
    assert.equal(attempted[0], undefined);
    assert.equal(calls.length, before);
  };

  start(); await drain();
  let state = await msg("state");
  assert.equal(state.enabled, false);
  assert.equal(state.selected, false);
  assert.equal(state.granted, false);
  assert.equal(state.mode, "ctrl");
  assert.equal(state.isMac, true);
  assert(!scripts.has(registration));
  assert(!injection.length);
  assert.equal(stored[key], undefined, "initial default OFF reads without storing");
  chrome.runtime.onInstalled.emit({ reason: "update" });
  chrome.runtime.onInstalled.emit({ reason: "chrome_update" });
  chrome.runtime.onStartup.emit(); await drain();
  assert.deepEqual(activeTabs, []);
  chrome.runtime.onInstalled.emit({ reason: "install" });
  chrome.runtime.onInstalled.emit({ reason: "install" }); await drain();
  assert.deepEqual(activeTabs, [url("welcome.html")]);
  start(); chrome.runtime.onStartup.emit(); await drain();
  assert.deepEqual(activeTabs, [url("welcome.html")]);
  // Denial or a revoked/stale grant does not select the feature.
  chrome.permissions.onAdded.emit({ origins: [origin] }); await drain();
  assert(!stored[key] && !scripts.has(registration));
  assert.equal((await msg("sync", welcome)).ok, true);
  assert(!scripts.has(registration));

  grants.add(origin);
  chrome.permissions.onAdded.emit({ origins: [origin] }); await drain();
  assert.equal(stored[key], true, "granted access survives a closed popup");
  assert.equal(stored.enabled, false, "grant does not change master OFF");
  assert(!scripts.has(registration));
  stored.enabled = true;
  chrome.storage.onChanged.emit({ enabled: { newValue: true } }, "local"); await drain();
  const script = scripts.get(registration);
  assert(script && script.persistAcrossSessions && !script.allFrames);
  assert.deepEqual([...script.matches], [origin]);
  assert.deepEqual([...script.js], ["content_script.js"]);
  assert.equal(script.world, "ISOLATED");
  assert(injection.length);
  assert(injection.every(x => x.target.tabId === 5 && x.target.frameIds[0] === 0 && x.files[0] === "content_script.js"));
  assert.equal((await msg("state", page)).registered, true);

  for (const sender of [
    page, { ...page, url: "https://outside.example/" }, { ...page, url: host + ".example/" },
    { ...welcome, frameId: 2 }, { ...welcome, url: url("other.html") },
    { ...welcome, url: url("welcome.html") + "?alien" }, { ...welcome, id: "other" },
    { id: "test", url: url("welcome.html") }, { ...welcome, url: url("popup.html") }
  ]) {
    silent("sync", sender);
    silent("disable", sender);
  }
  silent("state", { ...page, frameId: 1 });
  silent("state", { ...page, url: host + ".example/" });
  await drain();
  assert(scripts.has(registration) && grants.has(origin));
  assert.equal((await msg("disable", welcome)).ok, true);
  await drain();
  assert.equal(stored[key], false);
  assert(!scripts.has(registration) && !grants.has(origin));
  assert(calls.some(call => call[0] === "remove" && call[1] === origin));

  // Permission presence alone must not reactivate a saved OFF after restart.
  grants.add(origin); start(); await drain();
  assert(grants.has(origin) && !scripts.has(registration));
  stored[key] = "true";
  await msg("sync"); assert(!scripts.has(registration), "only boolean true enables Enterprise");
  stored[key] = true;
  await msg("sync", welcome); assert(scripts.has(registration));
  start(); chrome.runtime.onStartup.emit(); await drain();
  assert(scripts.has(registration));
  grants.delete(origin);
  chrome.permissions.onRemoved.emit({ origins: [origin] }); await drain();
  assert.equal(stored[key], false);
  assert(!scripts.has(registration));
  assert.deepEqual(activeTabs, [url("welcome.html")]);
  console.log("Enterprise manifest, strict sender, optional-host grant/deny/revoke/restart, first-install welcome: PASS");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
