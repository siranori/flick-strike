import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const tracks=[
  ["FLICK STRIKE","flick-strike.mp3","#52f5e8"],
  ["NEON COLLISION","neon-collision.mp3","#b9ff48"],
  ["MOONSTEP","moonstep.mp3","#d9f3ff"],
  ["CHASING THE SIGNAL","chasing-the-signal.mp3","#37e6b0"],
];
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

const target=await fetch(`${endpoint}/json/new?${encodeURIComponent(url)}`,{method:"PUT"}).then(response=>response.json());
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
const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;button.click();return true})()`);
const waitFor=async(expression,label,attempts=120)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`Timed out waiting for ${label}`)};
const press=key=>send("Input.dispatchKeyEvent",{type:"keyDown",key,code:key}).then(()=>send("Input.dispatchKeyEvent",{type:"keyUp",key,code:key}));

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"interactive main menu");
  const results=[];
  for(const [title,filename,expectedCyan] of tracks){
    assert.equal(await clickText("노래 고르기"),true);
    assert.equal(await clickText(title),true);
    const selected=await evaluate(`(()=>{const main=document.querySelector("main"),audio=document.querySelector("audio");return{phase:main?.className,src:audio?.currentSrc||audio?.src,preload:audio?.preload,cyan:main?getComputedStyle(main).getPropertyValue("--cyan").trim():""}})()`);
    assert.match(selected.phase,/phase-difficulty/);
    assert.ok(selected.src.endsWith(filename),`${title} selected ${selected.src}`);
    assert.equal(selected.preload,"auto");
    assert.equal(selected.cyan,expectedCyan,`${title} selected with ${selected.cyan}`);
    await evaluate(`globalThis.__flowStartAt=performance.now()`);
    assert.equal(await clickText("게임 시작"),true);
    await waitFor(`document.querySelector("audio")&&!document.querySelector("audio").paused`,`${title} audio start`);
    const audioStartLatencyMs=await evaluate(`performance.now()-globalThis.__flowStartAt`);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,`${title} playing`);
    const gameplayStartLatencyMs=await evaluate(`performance.now()-globalThis.__flowStartAt`);
    await waitFor(`(document.querySelector("audio")?.currentTime??0)>1.5`,`${title} music progress`);
    await waitFor(`document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length>=1`,`${title} first object`);
    const playing=await evaluate(`(()=>{const main=document.querySelector("main"),audio=document.querySelector("audio"),targets=[...document.querySelectorAll('[data-tile-role]')].map(item=>({id:item.dataset.tileId,role:item.dataset.tileRole}));return{time:audio?.currentTime??0,paused:audio?.paused,cyan:main?getComputedStyle(main).getPropertyValue("--cyan").trim():"",objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length,targets}})()`);
    assert.equal(playing.paused,false,`${title} music did not play`);
    assert.equal(playing.cyan,expectedCyan,`${title} playing with ${playing.cyan}`);
    assert.ok(playing.time>1.5,`${title} music did not advance`);
    assert.ok(playing.objects>=1&&playing.objects<=3,`${title} has ${playing.objects} game objects`);
    assert.equal(playing.targets.filter(item=>item.role==="active").length,1,`${title} did not keep exactly one active target`);
    assert.ok(playing.targets.filter(item=>item.role==="queued").length<=2,`${title} exceeded the normal-level queue`);
    assert.equal(new Set(playing.targets.map(item=>item.id)).size,playing.targets.length,`${title} duplicated a target id`);
    await press("Escape");
    await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,`${title} pause`);
    const pausedAt=await evaluate(`document.querySelector("audio")?.currentTime??0`);
    await delay(350);
    const paused=await evaluate(`(()=>{const audio=document.querySelector("audio");return{time:audio?.currentTime??0,paused:audio?.paused}})()`);
    assert.equal(paused.paused,true,`${title} music continued while paused`);
    assert.ok(Math.abs(paused.time-pausedAt)<.03,`${title} pause drifted ${paused.time-pausedAt}s`);
    assert.equal(await clickText("메인 메뉴"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,`${title} menu reset`);
    const reset=await evaluate(`(()=>{const audio=document.querySelector("audio");return{time:audio?.currentTime??0,paused:audio?.paused,objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel,.reward-effect.is-ring").length}})()`);
    assert.equal(reset.paused,true);
    assert.ok(reset.time<.03,`${title} reset retained ${reset.time}s`);
    assert.equal(reset.objects,0,`${title} retained ${reset.objects} objects`);
    results.push({title,cyan:selected.cyan,audioStartLatencyMs:Math.round(audioStartLatencyMs),gameplayStartLatencyMs:Math.round(gameplayStartLatencyMs),musicAt:Number(playing.time.toFixed(2)),objects:playing.objects,pauseDrift:Number((paused.time-pausedAt).toFixed(3))});
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({tracks:results,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
