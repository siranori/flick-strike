import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const durationMs=Number(process.env.MOBILE_PERF_AUDIT_MS??45_000);
const trackTitle=process.env.MOBILE_PERF_TRACK_TITLE??"CHASING THE SIGNAL";
const level=Math.min(4,Math.max(1,Number(process.env.MOBILE_PERF_LEVEL??4)));
const levelLabel=["","쉬움","보통","어려움","매우 어려움"][level];
const expectedMaxCore=level<=2?3:level+1;
assert.ok(["FLICK STRIKE","NEON COLLISION","MOONSTEP","CHASING THE SIGNAL"].includes(trackTitle),`unknown performance track ${trackTitle}`);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const target=await fetch(`${endpoint}/json/new?${encodeURIComponent("about:blank")}`,{method:"PUT"}).then(response=>response.json());
const socket=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{socket.once("open",resolve);socket.once("error",reject)});
let commandId=0;
const pending=new Map(),errors=[];
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++commandId;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}))});
socket.on("message",raw=>{
  const message=JSON.parse(raw.toString());
  if(message.id){const item=pending.get(message.id);if(!item)return;pending.delete(message.id);if(message.error)item.reject(new Error(message.error.message));else item.resolve(message.result)}
  else if(message.method==="Runtime.exceptionThrown")errors.push(message.params.exceptionDetails?.text??"Runtime exception");
  else if(message.method==="Log.entryAdded"&&message.params.entry.level==="error")errors.push(message.params.entry.text);
  else if(message.method==="Inspector.targetCrashed")errors.push("Browser renderer process crashed");
  else if(message.method==="Inspector.targetReloadedAfterCrash")errors.push("Browser renderer reloaded after a crash");
});
const evaluate=expression=>send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true}).then(result=>result.result.value);
const waitFor=async(expression,label,attempts=360)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`Timed out waiting for ${label}`)};
const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;button.click();return true})()`);
const keyByLabel={"↑ 타격":"ArrowUp","↗ 타격":"PageUp","→ 타격":"ArrowRight","↘ 타격":"PageDown","↓ 타격":"ArrowDown","↙ 타격":"End","← 타격":"ArrowLeft","↖ 타격":"Home"};
const keyCode={ArrowUp:38,ArrowRight:39,ArrowDown:40,ArrowLeft:37,Home:36,PageUp:33,End:35,PageDown:34};
const press=async key=>{const code=keyCode[key]??0,base={key,code:key,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code};await send("Input.dispatchKeyEvent",{type:"keyDown",...base});await send("Input.dispatchKeyEvent",{type:"keyUp",...base})};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable"),send("Performance.enable"),send("Network.enable"),send("Inspector.enable")]);
  await send("Network.clearBrowserCache");
  await send("Network.setCacheDisabled",{cacheDisabled:true});
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
  await send("Emulation.setCPUThrottlingRate",{rate:4});
  await send("Network.emulateNetworkConditions",{offline:false,latency:80,downloadThroughput:200_000,uploadThroughput:90_000,connectionType:"cellular4g"});
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`(()=>{globalThis.__mobilePerf={frames:[],longTasks:[],lowFxEntries:0,lowFxExits:0,last:0};const frame=now=>{const state=globalThis.__mobilePerf;if(state.last)state.frames.push(now-state.last);state.last=now;requestAnimationFrame(frame)};requestAnimationFrame(frame);try{new PerformanceObserver(list=>{for(const entry of list.getEntries())globalThis.__mobilePerf.longTasks.push(entry.duration)}).observe({type:"longtask",buffered:true})}catch{};const observe=()=>{if(!document.documentElement){setTimeout(observe,0);return}new MutationObserver(()=>{const low=document.querySelector("main")?.classList.contains("is-low-fx")??false,state=globalThis.__mobilePerf;if(low&&!state.low)state.lowFxEntries++;if(!low&&state.low)state.lowFxExits++;state.low=low}).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:["class"]})};observe()})()`});
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`(()=>{const Native=globalThis.AudioContext||globalThis.webkitAudioContext;globalThis.__mobileSfx={starts:0,ended:0,active:0,maxActive:0};if(!Native)return;const create=Native.prototype.createBufferSource;Native.prototype.createBufferSource=function(){const source=create.call(this),start=source.start;source.start=function(...args){const state=globalThis.__mobileSfx;state.starts++;state.active++;state.maxActive=Math.max(state.maxActive,state.active);source.addEventListener("ended",()=>{state.ended++;state.active--},{once:true});return start.apply(source,args)};return source}})()`});
  await send("Page.bringToFront");
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
  assert.equal(await clickText("노래 고르기"),true);
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(trackTitle)})&&!item.disabled)`,"track choice");
  assert.equal(await clickText(trackTitle),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"difficulty menu");
  assert.equal(await clickText(levelLabel),true);
  assert.equal(await clickText("게임 시작"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"game play");
  const gameplayAudio=await evaluate(`(()=>{const audio=document.querySelector("audio");return{paused:audio?.paused??true,time:audio?.currentTime??0,readyState:audio?.readyState??0,networkState:audio?.networkState??0}})()`);
  assert.equal(gameplayAudio.paused,false,"cold-cache music was still paused when gameplay began");
  assert.ok(gameplayAudio.time>.2,`cold-cache music had advanced only ${gameplayAudio.time.toFixed(3)}s when gameplay began`);
  await evaluate(`Object.assign(globalThis.__mobilePerf,{frames:[],longTasks:[],lowFxEntries:0,lowFxExits:0,last:0,low:false})`);

  const started=performance.now();
  let restarts=0,maxCore=0,maxNodes=0;
  while(performance.now()-started<durationMs){
    const state=await evaluate(`(()=>{const main=document.querySelector("main"),target=document.querySelector(".game-cube[aria-label].is-lit");return{phase:main?.className??"",label:target?.getAttribute("aria-label")??"",core:document.querySelectorAll(".ring-tunnel,.game-cube:not(.hit-flyoff),.dodge-wall").length,nodes:document.querySelectorAll("*").length}})()`);
    maxCore=Math.max(maxCore,state.core);maxNodes=Math.max(maxNodes,state.nodes);
    if(state.phase.includes("phase-gameover")){assert.equal(await clickText("다시 시작"),true);restarts++;await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"restart");continue}
    const key=keyByLabel[state.label];if(key)await press(key);
    await delay(70);
  }

  const report=await evaluate(`(()=>{const values=[...globalThis.__mobilePerf.frames].sort((a,b)=>a-b),at=p=>values[Math.min(values.length-1,Math.floor(values.length*p))]??0,tasks=globalThis.__mobilePerf.longTasks;return{frames:values.length,p50:at(.5),p95:at(.95),p99:at(.99),over50:values.filter(value=>value>50).length,longTasks:tasks.length,longTaskMs:tasks.reduce((sum,value)=>sum+value,0),lowFxEntries:globalThis.__mobilePerf.lowFxEntries,lowFxExits:globalThis.__mobilePerf.lowFxExits}})()`);
  const metrics=await send("Performance.getMetrics"),heap=metrics.metrics.find(item=>item.name==="JSHeapUsedSize")?.value??0;
  assert.ok(report.frames>600,`only ${report.frames} animation frames were sampled`);
  assert.ok(report.p95<55,`95th percentile frame gap reached ${report.p95.toFixed(1)}ms`);
  assert.ok(report.longTaskMs<durationMs*.15,`long tasks consumed ${Math.round(report.longTaskMs)}ms`);
  assert.ok(maxCore<=expectedMaxCore,`core targets accumulated to ${maxCore}`);
  assert.ok(maxNodes<360,`DOM grew to ${maxNodes} nodes`);
  assert.ok(heap<8_000_000,`heap grew to ${Math.round(heap/1e4)/100}MB`);
  if(await evaluate(`document.querySelector("main")?.classList.contains("phase-playing")`)){await press("Escape");await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"pause menu")}
  assert.equal(await clickText("메인 메뉴"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"cleanup");
  await waitFor(`globalThis.__mobileSfx.active===0`,"reward sound cleanup");
  const cleanup=await evaluate(`({objects:document.querySelectorAll(".ring-tunnel,.game-cube,.dodge-wall").length,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime})),sfx:{...globalThis.__mobileSfx}})`);
  assert.equal(cleanup.objects,0);assert.ok(cleanup.audio.every(item=>item.paused&&item.time===0));assert.ok(cleanup.sfx.starts>0,"mobile run did not exercise reward audio");assert.equal(cleanup.sfx.ended,cleanup.sfx.starts);assert.equal(cleanup.sfx.active,0);assert.ok(cleanup.sfx.maxActive<=3,`mobile reward audio overlapped ${cleanup.sfx.maxActive} sources`);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({track:trackTitle,level,durationSeconds:Math.round((performance.now()-started)/100)/10,cpuThrottle:4,network:"slow-4g",cache:"cold",gameplayAudio,restarts,maxCore,maxNodes,heapMB:Math.round(heap/1e4)/100,...report,cleanup,errors}));
}finally{
  await send("Emulation.setCPUThrottlingRate",{rate:1}).catch(()=>{});
  await send("Network.setCacheDisabled",{cacheDisabled:false}).catch(()=>{});
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
