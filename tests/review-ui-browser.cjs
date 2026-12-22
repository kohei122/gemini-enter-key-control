// Separated Chromium, Chrome or Edge profile. Never open a store, AI session or LP.
const {spawn}=require("node:child_process"), fs=require("node:fs/promises"), path=require("node:path");
const assert=require("node:assert/strict");
const {once}=require("node:events");
const {setTimeout:wait}=require("node:timers/promises");
const [exe,brand,out,source,baseline]=process.argv.slice(2);
const root=path.resolve(__dirname,"..");
const pipe=brand==="Chrome";
const result={brand,checks:[],fail:null,errors:[]};
let browser,proc,seq=0,pending=new Map();
function onMessage(message){
  if(message.method==="Runtime.exceptionThrown")result.errors.push(message.params.exceptionDetails.text);
  const p=pending.get(message.id);if(!p)return;
  pending.delete(message.id);clearTimeout(p.timer);
  if(message.error)p.reject(new Error(message.error.message));else p.resolve(message.result);
}
function cdp(method,params={},sessionId){
  return new Promise((resolve,reject)=>{
    const id=++seq, packet=JSON.stringify({id,method,params,sessionId});
    const timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout: "+method));},8000);
    pending.set(id,{resolve,reject,timer});
    if(pipe)proc.stdio[3].write(packet+"\0");else browser.send(packet);
  });
}
const later=async (label,fn)=>{
  let tail;
  for(let i=0;i<110;i++){
    try{if(await fn()){result.checks.push(label);return;}}catch(e){tail=e;}
    await wait(40);
  }
  throw Error(label+(tail?" ("+tail.message+")":""));
};
const exec=async (s,expression)=>{
  const r=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true,userGesture:true},s);
  if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
  return r.result.value;
};
const targets=async()=> (await cdp("Target.getTargets")).targetInfos;
const attach=async id=>(await cdp("Target.attachToTarget",{targetId:id,flatten:true})).sessionId;
async function open(url,width,height){
  const {targetId}=await cdp("Target.createTarget",{url});
  const s=await attach(targetId);
  await cdp("Runtime.enable",{},s);
  await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false},s);
  return s;
}
const settled=(s)=>exec(s,"document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))").catch(()=>{});
const capture=async (s,name)=>{
  await settled(s);
  const full=name.includes("welcome")||name==="approved-design";
  const metrics=full?(await cdp("Page.getLayoutMetrics",{},s)).cssContentSize:null;
  const r=await cdp("Page.captureScreenshot",{format:"png",...(full?{captureBeyondViewport:true,
    clip:{x:0,y:0,width:metrics.width,height:metrics.height,scale:1}}:{})},s);
  await fs.writeFile(path.join(out,brand+"-"+name+".png"),Buffer.from(r.data,"base64"));
};
function sel(id){return "document.getElementById("+JSON.stringify(id)+")";}
const checked=(s,id)=>exec(s,sel(id)+".checked");
const click=(s,id)=>exec(s,sel(id)+".click()");
const setOption=(s,id,val)=>exec(s,sel(id)+".value="+JSON.stringify(val)+";"+sel(id)+".dispatchEvent(new Event('change',{bubbles:true}))");
async function key(s,key,code,mods=0){
  for(const type of ["rawKeyDown","keyUp"])await cdp("Input.dispatchKeyEvent",{type,key,code:key,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code,modifiers:mods},s);
}
async function run(){
  const profile=await fs.mkdtemp(path.join(out,"isolated-"));
  proc=spawn(exe,["--headless=new",pipe?"--remote-debugging-pipe":"--remote-debugging-port=0",
    "--enable-unsafe-extension-debugging","--disable-background-networking","--disable-sync","--disable-component-update",
    "--no-first-run","--no-default-browser-check","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost","--no-proxy-server",
    "--user-data-dir="+profile,"about:blank"],{windowsHide:true,stdio:pipe?["ignore","ignore","ignore","pipe","pipe"]:"ignore"});
  if(pipe){
    let buffer=Buffer.alloc(0);
    proc.stdio[4].on("data",b=>{buffer=Buffer.concat([buffer,b]);for(let i;(i=buffer.indexOf(0))>=0;){
      const packet=buffer.subarray(0,i);buffer=buffer.subarray(i+1);if(packet.length)onMessage(JSON.parse(packet));
    }});
  }else{
    let bind;
    await later("Edge isolated DevTools endpoint",async()=>{bind=await fs.readFile(path.join(profile,"DevToolsActivePort"),"utf8").catch(()=>null);return !!bind;});
    const [port,url]=bind.trim().split(/\r?\n/);browser=new WebSocket("ws://127.0.0.1:"+port+url);
    await once(browser,"open");browser.addEventListener("message",e=>onMessage(JSON.parse(e.data)));
  }
  result.version=(await cdp("Browser.getVersion")).product;
  const {id}=await cdp("Extensions.loadUnpacked",{path:path.resolve(root)});
  const base="chrome-extension://"+id+"/";
  let target;
  await later("first install automatically opens welcome, once",async()=>{
    const a=(await targets()).filter(x=>x.type==="page"&&x.url===base+"welcome.html");target=a[0];return a.length===1;
  });
  const w=await attach(target.targetId);await cdp("Runtime.enable",{},w);
  await cdp("Emulation.setDeviceMetricsOverride",{width:1160,height:900,deviceScaleFactor:1,mobile:false},w);
  const p=await open(base+"popup.html",240,610);
  for(const s of [w,p])await later("settings initialized",()=>exec(s,"document.documentElement.dataset.settingsReady==='true'"));
  const expected=["gemini-service-toggle","enterprise-service-toggle","notebook-service-toggle","chat-service-toggle","flow-service-toggle","google-ai-mode-toggle"];
  for(const s of [p,w]) assert.deepEqual(await exec(s,"[...document.querySelectorAll('.service-toggle')].map(x=>x.id)"),expected);
  for(const s of [p,w]){
    assert.equal(await checked(s,"enterprise-service-toggle"),false);
    assert.equal(await exec(s,"chrome.permissions.contains({origins:['https://enterprise.gemini.google.com/*']})"),false);
  }
  assert.equal(await exec(w,"document.querySelector('#toggle')===null && !document.querySelector('#reset')"),true);
  assert.equal(await exec(p,"document.querySelector('#secondary-toggle')===null && !!document.querySelector('#toggle')"),true);
  const vars=["enabled","mode","geminiEnabled","flowEnabled","flowCurrentEnabled","geminiEnterpriseEnabled"];
  await exec(p,"chrome.storage.local.set({enabled:false, mode:'ctrl', geminiEnabled:false, flowEnabled:false, flowCurrentEnabled:false})");
  await later("global OFF in welcome & Flow shift-only notice preserved",()=>exec(w,"!document.getElementById('global-off').hidden&&document.getElementById('flow-service-toggle').disabled&&document.getElementById('key').value==='ctrl'"));
  assert.equal(await checked(p,"toggle"),false);
  assert.equal(await checked(w,"gemini-service-toggle"),false);
  await setOption(w,"key","combo");
  await later("welcome mode updates popup storage and radio",()=>exec(p,"document.querySelector('[name=mode]:checked').value==='combo'"));
  await exec(p,"document.querySelector('[name=mode][value=shift]').click()");
  await later("popup mode updates welcome and Flow returns without requesting",()=>exec(w,"document.getElementById('key').value==='shift'&&!document.getElementById('flow-service-toggle').disabled"));
  const v=await exec(w,"chrome.storage.local.get("+JSON.stringify(vars)+")");
  assert.deepEqual(v,{enabled:false,mode:"shift",geminiEnabled:false,flowEnabled:false,flowCurrentEnabled:false});
  await click(w,"gemini-service-toggle");
  await later("service settings sync without changing master",()=>exec(p,"document.getElementById('gemini-service-toggle').checked&&!document.getElementById('toggle').checked"));
  await click(p,"toggle");
  await later("master ON reflected in welcome",()=>exec(w,"document.getElementById('global-off').hidden"));
  assert.equal(await exec(w,"chrome.permissions.contains({origins:['https://enterprise.gemini.google.com/*']})"),false);
  // Simulate only the prompt decision. Actual extension code handles denial/sync.
  await exec(w,"window.requests=[];chrome.permissions.request=async x=>{window.requests.push(x);return false;}");
  await click(w,"enterprise-service-toggle");
  await later("Enterprise declined stays OFF, only exact optional origin requested",()=>exec(w,"!document.getElementById('enterprise-service-toggle').checked&&window.requests.length===1"));
  assert.deepEqual(await exec(w,"window.requests"),[{origins:["https://enterprise.gemini.google.com/*"]}]);
  // Synthetic IME composition plus genuine browser keyboard events.
  await cdp("Page.bringToFront",{},w);
  await exec(w,"{const e=document.getElementById('demo');e.focus();e.value='sample';e.setSelectionRange(6,6)}");
  await cdp("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",text:"\r",unmodifiedText:"\r",windowsVirtualKeyCode:13},w);
  await cdp("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13},w);
  await later("practice plain Enter produces a native newline",()=>exec(w,"document.getElementById('demo').value==='sample\\n'"));
  await key(w,"Enter",13,8);
  await later("practice Shift+Enter acknowledges without sending",()=>exec(w,"document.getElementById('feedback').dataset.message==='welcomeMatched'&&document.getElementById('demo').value==='sample\\n'"));
  await setOption(w,"key","ctrl");
  await later("practice mode changes immediately",()=>exec(w,"document.getElementById('keys').textContent.includes('Ctrl+Enter')"));
  await key(w,"Enter",13,8);
  await later("old practice shortcut no longer matches",()=>exec(w,"document.getElementById('feedback').dataset.message==='welcomeWrongKey'"));
  await exec(w,"document.getElementById('demo').dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}))");
  await key(w,"Enter",13,2);
  assert.equal(await exec(w,"document.getElementById('feedback').dataset.message"),"welcomeWrongKey");
  await exec(w,"document.getElementById('demo').dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));document.getElementById('demo').value=''");
  result.checks.push("practice ignores the send shortcut during composition");
  const getLinks=s=>exec(s,"[...document.querySelectorAll('[data-link]')].map(a=>[a.dataset.link,a.href,a.target])");
  const review=brand==="Edge"?"https://microsoftedge.microsoft.com/addons/detail/hjcjkabbaeehomfafjdmffckeebecfai":
    "https://chromewebstore.google.com/detail/gemini-enter-key-control/fndfibaagpmeokoiaofhbdingmncimmi";
  await cdp("Page.reload",{},p);
  await later("reloaded popup preserves service and send-mode settings",()=>exec(p,"document.documentElement.dataset.settingsReady==='true'&&document.querySelector('[name=mode]:checked').value==='ctrl'&&document.getElementById('gemini-service-toggle').checked"));
  assert.equal((await targets()).filter(t=>t.type==="page"&&t.url===base+"welcome.html").length,1);
  const languages=await exec(w,"[...document.getElementById('language-select').options].slice(1).map(x=>x.value)");
  assert.equal(languages.length,20);
  for(const lang of languages){
    await setOption(w,"language-select",lang);
    for(const s of [w,p]){
      await later(lang+" synchronized with "+(s===w?"welcome":"popup"),()=>exec(s,"document.documentElement.lang==="+JSON.stringify(lang.replaceAll("_","-"))));
      assert.equal(await exec(s,"document.documentElement.dir"),lang==="ar"?"rtl":"ltr");
      const links=await getLinks(s);
      assert(links.every(([type,url,tab])=>tab==="_blank"&&url===({guide:base+"welcome.html",landing:"https://www.ori-marusin.com/"+(lang==="ja"?"":"en/")+"extensions",rating:review})[type]));
      assert((await exec(s,"document.body.scrollWidth"))<=(s===w?1160:240));
      assert(await exec(s,"[...document.querySelectorAll('[data-i18n]')].every(x=>x.textContent.trim())"));
    }
  }
  await setOption(w,"language-select","ja");
  await setOption(w,"key","shift");
  await later("JA viewport and native default shortcut",()=>exec(w,"document.documentElement.lang==='ja'&&document.getElementById('key').value==='shift'"));
  await later("JA popup synchronized",()=>exec(p,"document.documentElement.lang==='ja'"));
  await cdp("Page.bringToFront",{},w);await exec(w,"document.activeElement?.blur()");await capture(w,"welcome-ja");
  await cdp("Page.bringToFront",{},p);await capture(p,"popup-ja");
  await setOption(w,"language-select","ar");
  await later("RTL narrow view text ready",()=>exec(w,"document.documentElement.dir==='rtl'"));
  await cdp("Emulation.setDeviceMetricsOverride",{width:340,height:950,deviceScaleFactor:1,mobile:false},w);
  assert((await exec(w,"document.body.scrollWidth"))<=340);
  await cdp("Page.bringToFront",{},w);await capture(w,"welcome-rtl-narrow");
  if(source){
    // Read the supplied prototype without navigating to any external link.
    const original=await fs.readFile(source,"utf8");
    const design=await open("about:blank",1160,900);
    await cdp("Page.enable",{},design);
    const frame=(await cdp("Page.getFrameTree",{},design)).frameTree.frame.id;
    await cdp("Page.setDocumentContent",{frameId:frame,html:original},design);
    await cdp("Page.bringToFront",{},design);await capture(design,"approved-design");
  }
  if(baseline){
    const ext=path.join(out,"upgrade-fixture");
    const packageFiles=["manifest.json","service_worker.js","content_script.js","flow_main_world.js","google_ai_mode.js",
      "google_flow_current.js","popup.html","popup.js","icon16.png","icon48.png","icon128.png","_locales"];
    await fs.mkdir(ext);
    for(const name of packageFiles)await fs.cp(path.join(baseline,name),path.join(ext,name),{recursive:true});
    const legacy=(await cdp("Extensions.loadUnpacked",{path:ext})).id;
    assert.notEqual(legacy,id);
    const entry="chrome-extension://"+legacy+"/", legacyPage=await open(entry+"popup.html",240,620);
    await later("old build identifies as 1.6.13",()=>exec(legacyPage,"chrome.runtime.getManifest().version==='1.6.13'&&!!document.querySelector('[name=mode]')"));
    await exec(legacyPage,"localStorage.setItem('forceLang','ja');chrome.storage.local.set({enabled:false,mode:'ctrl',notebookEnabled:false})");
    for(const name of [...packageFiles,"settings.js","welcome.html","welcome.css","welcome-logo-horizontal.webp",
      "welcome-logo-footer.webp","welcome-app-icon.png"])await fs.cp(path.join(root,name),path.join(ext,name),{recursive:true,force:true});
    await exec(legacyPage,"setTimeout(()=>chrome.runtime.reload(),0);true");
    await later("legacy popup closes while reloading same extension id",async()=>{
      return !(await targets()).some(x=>x.url===entry+"popup.html");
    });
    const upgraded=await open(entry+"popup.html",240,620);
    await later("same extension id upgraded to 1.7.1",()=>exec(upgraded,"chrome.runtime.getManifest().version==='1.7.1'"));
    await later("upgrade preserves OFF, service OFF, language and shortcut; Enterprise stays OFF",()=>exec(upgraded,"document.documentElement.dataset.settingsReady==='true' && document.documentElement.lang==='ja' && !document.getElementById('toggle').checked && !document.getElementById('enterprise-service-toggle').checked && !document.getElementById('notebook-service-toggle').checked && document.querySelector('[name=mode]:checked').value==='ctrl'"));
    assert.equal((await targets()).filter(t=>t.type==="page"&&t.url===entry+"welcome.html").length,0);
    assert.equal(await exec(upgraded,"chrome.permissions.contains({origins:['https://enterprise.gemini.google.com/*']})"),false);
    result.checks.push("same-id 1.6.13 reload does not open welcome or grant Enterprise");
  }
  assert.deepEqual(result.errors,[]);
}
run().catch(e=>{result.fail=e.stack;process.exitCode=1;}).finally(async()=>{
  await fs.writeFile(path.join(out,brand+".json"),JSON.stringify(result,null,2));
  console.log(JSON.stringify({brand,checks:result.checks.length,fail:result.fail}));
  if(proc){try{await Promise.race([cdp("Browser.close"),wait(500)]);}catch{} if(proc.exitCode===null)proc.kill();}
  browser?.close();
});
