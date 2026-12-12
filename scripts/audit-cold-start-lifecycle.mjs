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
const waitFor=async(expression,label,attempts=600)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`Timed out waiting for ${label}`)};
const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;button.click();return true})()`);
const sample=()=>evaluate(`(()=>{const audio=document.querySelector("audio"),main=document.querySelector("main"),targets=[...document.querySelectorAll("[data-tile-id][data-tile-role]")].map(item=>({id:item.dataset.tileId,role:item.dataset.tileRole}));return{phase:main?.className??"",status:document.querySelector(".countdown span")?.textContent??"",time:audio?.currentTime??0,paused:audio?.paused??true,readyState:audio?.readyState??0,objects:targets.length,targets}})()`);
const pressEscape=async()=>{await send("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape"});await send("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape"})};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable"),send("Network.enable")]);
  await send("Network.clearBrowserCache");
  await send("Network.setCacheDisabled",{cacheDisabled:true});
  await send("Network.emulateNetworkConditions",{offline:false,latency:1500,downloadThroughput:500_000,uploadThroughput:100_000,connectionType:"cellular4g"});
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
  awayTargetId=(await send("Target.createTarget",{url:"about:blank"})).targetId;
  await send("Target.activateTarget",{targetId:target.id});
  for(const text of ["노래 고르기","CHASING THE SIGNAL","게임 시작"]){assert.equal(await clickText(text),true);await delay(80)}
  await waitFor(`document.querySelector("main")?.classList.contains("phase-countdown")`,"cold countdown");
  const beforeHide=await sample();
  assert.match(beforeHide.phase,/phase-countdown/);
  assert.equal(beforeHide.status,"음악 준비 중");
  assert.ok(beforeHide.time<.2,`delayed music unexpectedly advanced ${beforeHide.time.toFixed(3)}s before backgrounding`);
  await send("Target.activateTarget",{targetId:awayTargetId});
  await waitFor(`document.visibilityState==="hidden"`,"hidden cold start");
  await evaluate(`window.dispatchEvent(new PageTransitionEvent("pagehide"))`);
  await delay(2200);
  const hidden=await sample();
  assert.match(hidden.phase,/phase-countdown/,"cold countdown advanced while hidden");
  assert.ok(hidden.time-beforeHide.time<.08,`music advanced ${(hidden.time-beforeHide.time).toFixed(3)}s while hidden`);
  await send("Target.activateTarget",{targetId:target.id});
  await waitFor(`document.visibilityState==="visible"`,"visible cold start");
  await evaluate(`window.dispatchEvent(new PageTransitionEvent("pageshow"))`);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")&&(document.querySelector("audio")?.currentTime??0)>1.5&&document.querySelectorAll("[data-tile-role=active]").length===1`,"music-aligned play after cold background return");
  const recovered=await sample();
  assert.equal(recovered.paused,false);
  assert.ok(recovered.time>1.5,"music did not recover before gameplay");
  assert.ok(recovered.objects>0&&recovered.objects<=3,`cold return created ${recovered.objects} objects`);
  assert.equal(new Set(recovered.targets.map(item=>item.id)).size,recovered.targets.length,"cold return duplicated a queued target");
  await pressEscape();
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"pause cleanup");
  assert.equal(await clickText("메인 메뉴"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"main cleanup");
  const cleanup=await sample();
  assert.equal(cleanup.objects,0);
  assert.equal(cleanup.paused,true);
  assert.equal(cleanup.time,0);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({coldStartLifecycle:"buffer-background-resume-aligned",beforeHide,hidden,recovered,cleanup,errors}));
}finally{
  await send("Network.setCacheDisabled",{cacheDisabled:false}).catch(()=>{});
  if(awayTargetId)await send("Target.closeTarget",{targetId:awayTargetId}).catch(()=>{});
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
