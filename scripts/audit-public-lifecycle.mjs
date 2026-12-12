import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const target=await fetch(`${endpoint}/json/new?${encodeURIComponent("about:blank")}`,{method:"PUT"}).then(response=>response.json());
let awayTargetId=null;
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
});
const evaluate=expression=>send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true}).then(result=>result.result.value);
const waitFor=async(expression,label,attempts=180)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`Timed out waiting for ${label}`)};
const snapshot=()=>evaluate(`(()=>{const audio=document.querySelector("audio"),object=document.querySelector(".game-cube[aria-label],.dodge-wall[aria-label],.ring-tunnel"),match=object?.style.transform.match(/translateZ\\((-?[\\d.]+)px\\)/);return{phase:document.querySelector("main")?.className,visibility:document.visibilityState,time:audio?.currentTime??0,paused:audio?.paused,objectZ:match?Number(match[1]):null,remaining:document.querySelector(".remaining-time")?.textContent??"",at:performance.now()}})()`);
const keyByLabel={"↑ 타격":"ArrowUp","↗ 타격":"PageUp","→ 타격":"ArrowRight","↘ 타격":"PageDown","↓ 타격":"ArrowDown","↙ 타격":"End","← 타격":"ArrowLeft","↖ 타격":"Home"};
const keyCode={ArrowUp:38,ArrowRight:39,ArrowDown:40,ArrowLeft:37,Home:36,PageUp:33,End:35,PageDown:34};
const press=async key=>{const code=keyCode[key]??0,base={key,code:key,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code};await send("Input.dispatchKeyEvent",{type:"keyDown",...base});await send("Input.dispatchKeyEvent",{type:"keyUp",...base})};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`(()=>{const Native=globalThis.AudioContext||globalThis.webkitAudioContext;globalThis.__lifecycleSfx={starts:0,ended:0,active:0,lastEndedAt:0};if(!Native)return;const create=Native.prototype.createBufferSource;Native.prototype.createBufferSource=function(){const source=create.call(this),start=source.start;source.start=function(...args){const state=globalThis.__lifecycleSfx;state.starts++;state.active++;source.addEventListener("ended",()=>{state.ended++;state.active--;state.lastEndedAt=performance.now()},{once:true});return start.apply(source,args)};return source}})()`});
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
  awayTargetId=(await send("Target.createTarget",{url:"about:blank"})).targetId;
  await send("Target.activateTarget",{targetId:target.id});
  await waitFor(`document.visibilityState==="visible"`,"active game tab",40);
  for(const text of ["노래 고르기","FLICK STRIKE","게임 시작"]){
    assert.equal(await evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));button?.click();return!!button})()`),true);
  }
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")&&(document.querySelector("audio")?.currentTime??0)>2&&!!document.querySelector(".game-cube[aria-label],.dodge-wall[aria-label],.ring-tunnel")`,"active play");
  await waitFor(`!!document.querySelector(".game-cube.is-lit[aria-label]")`,"audible hit window");
  const hitLabel=await evaluate(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")??""`),hitKey=keyByLabel[hitLabel];
  assert.ok(hitKey,`no key for ${hitLabel}`);await press(hitKey);await waitFor(`globalThis.__lifecycleSfx.active>0`,"active reward sound");
  await evaluate(`(()=>{globalThis.__flickLifecycleEvents=[];document.addEventListener("visibilitychange",()=>{const audio=document.querySelector("audio"),object=document.querySelector(".game-cube[aria-label],.dodge-wall[aria-label],.ring-tunnel"),match=object?.style.transform.match(/translateZ\\((-?[\\d.]+)px\\)/);globalThis.__flickLifecycleEvents.push({state:document.visibilityState,time:audio?.currentTime??0,paused:audio?.paused,objectZ:match?Number(match[1]):null,at:performance.now()})})})()`);
  const active=await snapshot();
  const beforeHide=await snapshot();
  await send("Target.activateTarget",{targetId:awayTargetId});
  await waitFor(`document.visibilityState==="hidden"`,"hidden game tab",40);
  await delay(80);
  const hiddenSfx=await evaluate(`({...globalThis.__lifecycleSfx,transients:document.querySelectorAll(".hit-wave-pool.is-active,.dodge-wave-pair,.reward-effect.is-ring,.hit-flyoff,.judge-ball.is-strong-impact,.feedback").length,checkedAt:performance.now()})`);
  await delay(1500);
  await send("Target.activateTarget",{targetId:target.id});
  await waitFor(`document.visibilityState==="visible"&&!document.querySelector("audio")?.paused`,"visible music resume",40);
  const resumed=await snapshot();
  const lifecycleEvents=await evaluate(`globalThis.__flickLifecycleEvents??[]`),hiddenEvent=lifecycleEvents.find(item=>item.state==="hidden"),visibleEvent=lifecycleEvents.findLast(item=>item.state==="visible");
  await delay(550);
  const advanced=await snapshot();
  assert.match(resumed.phase,/phase-playing/);
  assert.equal(resumed.paused,false,"music did not resume after page activation");
  assert.ok(hiddenEvent,"page did not receive a hidden visibility event");
  assert.ok(visibleEvent,"page did not receive a visible visibility event");
  assert.equal(hiddenEvent.paused,true,"music was not paused by the hidden event");
  assert.equal(hiddenSfx.active,0,"reward audio kept playing after the page was hidden");
  assert.equal(hiddenSfx.ended,hiddenSfx.starts,"a hidden reward source did not end promptly");
  assert.equal(hiddenSfx.transients,0,"reward visuals remained after the page was hidden");
  assert.ok(hiddenSfx.lastEndedAt-hiddenEvent.at<120,`hidden reward audio lasted ${Math.round(hiddenSfx.lastEndedAt-hiddenEvent.at)}ms`);
  assert.ok(visibleEvent.time-hiddenEvent.time<.2,`hidden music advanced ${(visibleEvent.time-hiddenEvent.time).toFixed(3)}s`);
  if(hiddenEvent.objectZ!==null&&visibleEvent.objectZ!==null)assert.ok(Math.abs(visibleEvent.objectZ-hiddenEvent.objectZ)<180,`object jumped ${visibleEvent.objectZ-hiddenEvent.objectZ}px while hidden`);
  assert.ok(advanced.time-resumed.time>.35&&advanced.time-resumed.time<.85,`resumed music advanced ${(advanced.time-resumed.time).toFixed(3)}s`);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({requestedHiddenMs:1500,actualHiddenMs:visibleEvent.at-hiddenEvent.at,activationLatencyMs:hiddenEvent.at-beforeHide.at,hiddenSfx,active,beforeHide,hiddenEvent,visibleEvent,resumed,advanced,errors}));
}finally{
  if(awayTargetId)await send("Target.closeTarget",{targetId:awayTargetId}).catch(()=>{});
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
