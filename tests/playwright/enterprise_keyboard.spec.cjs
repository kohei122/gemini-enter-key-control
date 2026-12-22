const { test: base, expect, chromium } = require('@playwright/test');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const origin = 'https://enterprise.gemini.google.com';
const source = path.resolve(__dirname, '../../content_script.js');
const doc = '<!doctype html><meta charset="utf-8"><title>Enterprise local dummy</title>' +
  '<style>[contenteditable]{min-height:30px;white-space:pre-wrap}button{display:inline-block}</style>' +
  '<main><div class="input-box composer-input-box" id="root">' +
  '<div><div><div class="composer-ce-input" role="textbox" contenteditable="true" id="editor"></div></div></div>' +
  '<button type="button" class="composer-add-btn">Add</button><button type="button" class="composer-model-btn">Model</button>' +
  '<button type="button" class="composer-send-btn ai-element-send--ready" aria-label="任意の言語" id="send">Send</button>' +
  '</div><div class="composer-ce-input" role="textbox" contenteditable="true" id="outside"></div></main>' +
  '<script src="/test-page.js"></script>';
const script = "window.model={sends:0,network:0,received:0};" +
  "document.addEventListener('click',e=>{if(e.target.closest('button.composer-send-btn'))model.sends++});" +
  "document.addEventListener('keydown',e=>{if(e.target.id==='editor'&&e.key==='Enter')model.received++});";
const bg = "chrome.runtime.onMessage.addListener((m,s,respond)=>{" +
  "if(m?.type!=='gec-enterprise-state')return;" +
  "chrome.storage.local.get(null).then(x=>respond({enabled:x.enabled===true," +
  "selected:x.geminiEnterpriseEnabled===true,granted:x.testGranted===true,registered:true}));return true});";

const test = base.extend({
  local: async ({}, use) => {
    const parent = await fs.realpath(os.tmpdir());
    const tmp = await fs.mkdtemp(path.join(parent, 'gekc-enterprise-keyboard-'));
    let context;
    try {
      const ext=path.join(tmp,'ext');
      await fs.mkdir(ext);
      await fs.copyFile(source, path.join(ext,'content_script.js'));
      await fs.writeFile(path.join(ext, 'worker.js'), bg);
      await fs.writeFile(path.join(ext, 'manifest.json'), JSON.stringify({
        manifest_version:3, name:"Enterprise content test fixture", version:"1",
        permissions:["storage"], background:{service_worker:"worker.js"},
        content_scripts:[{matches:[origin+"/*"],js:["content_script.js"],run_at:"document_idle"}]
      }));
      context = await chromium.launchPersistentContext(path.join(tmp,'profile'), {
        channel: 'chromium', headless: true,
        args: ['--disable-extensions-except='+ext,'--load-extension='+ext,
          '--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND'],
      });
      const outgoing=[];
      await context.route('**/*', route=>{
        const u = new URL(route.request().url());
        if(u.origin===origin && route.request().method()==='GET'){
          if(u.pathname==='/test-page.js')return route.fulfill({body:script,contentType:'text/javascript'});
          if(u.pathname==='/'||u.pathname==='/cid/local/sessions/local'){
            return route.fulfill({body:doc,contentType:'text/html; charset=utf-8',
              headers:{'Content-Security-Policy':"default-src 'self'; style-src 'unsafe-inline'; connect-src 'none'; form-action 'none'"}});
          }
        }
        outgoing.push(u.origin);
        return route.abort();
      });
      const worker=context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
      const page=await context.newPage();
      const open=async(prefs={}, route='/cid/local/sessions/local')=>{
        await worker.evaluate(v=>chrome.storage.local.set(v),{enabled:true,mode:"shift",geminiEnterpriseEnabled:true,testGranted:true,...prefs});
        await page.goto(origin+route);
        await page.bringToFront();
        await expect(page.locator('html')).toHaveAttribute('data-gemini-enter-key-control-initialized',/.+/);
        await expect.poll(()=>page.evaluate(()=>!!window.model)).toBe(true);
        // Observe state acknowledgment in the test worker without exposing it to product DOM.
        await expect.poll(()=>worker.evaluate(()=>!!chrome.runtime.id)).toBe(true);
      };
      const data=()=>page.evaluate(()=>window.model);
      await use({context, worker, page, open, data});
      expect(outgoing).toEqual([]);
    } finally {
      if(context)await context.close();
      const resolved=await fs.realpath(tmp);
      if(path.dirname(resolved)===parent && path.basename(resolved).startsWith('gekc-enterprise-keyboard-')){
        await fs.rm(resolved,{recursive:true,force:true});
      }
    }
  }
});

for(const [mode,key] of [['shift','Shift+Enter'],['ctrl','Control+Enter'],['combo','Shift+Control+Enter'],
  ['both','Control+Enter'],['cmd','Meta+Enter'],['shiftCmd','Shift+Meta+Enter']]){
  test(mode+' uses existing shortcut and a single send',async({local})=>{
    const {page,open,data}=local;
    await open({mode,devForceMacPlatform:mode==='cmd'||mode==='shiftCmd'},mode==='shift'?'/':undefined);
    const editor=page.locator('#editor');
    await editor.fill('first');
    // The DOM-ready marker precedes asynchronous storage and worker replies.
    await expect.poll(async()=>{
      const previous=(await data()).received;
      await editor.fill('first');await editor.press('End');await editor.press('Enter');
      return (await editor.innerText()).includes('\n') && (await data()).received===previous;
    }).toBe(true);
    await page.keyboard.type('second');
    await expect(editor).toHaveText('first second',{useInnerText:true});
    await editor.press(key);
    await editor.press(key);
    expect((await data()).sends).toBe(1);
  });
}
test('unknown, hidden, disabled, ambiguous and stopping send candidates fail closed',async({local})=>{
  const {page,open,data}=local;await open();
  const editor=page.locator('#editor');
  // Wait for the production listener to consume unmatched Alt+Enter.
  await expect.poll(async()=>{
    const prev=(await data()).received;
    await editor.press('Alt+Enter');
    return (await data()).received===prev;
  }).toBe(true);
  const candidates=[
    "b.classList.remove('ai-element-send--ready')",
    "b.setAttribute('aria-disabled','true')",
    "b.style.visibility='hidden'",
    "b.classList.add('ai-element-send--stop')",
    "b.setAttribute('type','submit')",
    "b.after(b.cloneNode(true))",
    "b.setAttribute('aria-busy','true')",
    "b.style.opacity='0'"
  ];
  for(const change of candidates){
    await page.locator('#root').evaluate((root,change)=>{
      const a=root._enterpriseMarkup??=root.innerHTML;
      root.innerHTML=a;
      const b=root.querySelector('#send');
      Function('b',change)(b);
    },change);
    await editor.fill('test');
    const prev=await data();
    await editor.press('Shift+Enter');
    expect(await data()).toEqual(prev);
  }
});
test('controls only composer and leaves actual composition to the site',async({local})=>{
  const {page,open,data}=local;await open();
  const editor=page.locator('#editor'),outside=page.locator('#outside');
  await outside.fill('outside');await outside.press('Shift+Enter');
  expect((await data()).sends).toBe(0);
  await editor.fill('draft');
  await editor.evaluate(e=>e.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true})));
  await editor.press('Shift+Enter');
  expect((await data()).sends).toBe(0);
  await editor.evaluate(e=>e.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));
});
test('revocation refresh disables an already running content adapter',async({local})=>{
  const {page,worker,open,data}=local;await open();
  const editor=page.locator('#editor');await editor.fill('draft');
  await expect.poll(async()=>{
    const prev=(await data()).received;await editor.press('Alt+Enter');
    return (await data()).received===prev;
  }).toBe(true);
  await worker.evaluate(async ()=>{
    await chrome.storage.local.set({testGranted:false});
    const tabs=await chrome.tabs.query({});
    await Promise.all(tabs.map(tab=>chrome.tabs.sendMessage(tab.id,{type:'gec-enterprise-refresh'}).catch(()=>{})));
  });
  const original=(await data()).received;
  await expect.poll(async()=>{await editor.press('Alt+Enter');return (await data()).received;}).toBeGreaterThan(original);
  await editor.press('Shift+Enter');
  expect((await data()).sends).toBe(0);
});

test('missing permission and strict OFF leave native key behavior unchanged',async({local})=>{
  const {page,open,data}=local;
  for(const prefs of [{testGranted:false},{geminiEnterpriseEnabled:'true'},{enabled:false}]){
    await open(prefs);await page.locator('#editor').fill('draft');await page.locator('#editor').press('Shift+Enter');
    expect((await data()).received).toBe(1);
    expect((await data()).sends).toBe(0);
  }
});
