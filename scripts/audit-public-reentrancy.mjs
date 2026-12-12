import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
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
});
const evaluate=expression=>send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true}).then(result=>result.result.value);
const waitFor=async(expression,label,attempts=240)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`Timed out waiting for ${label}`)};
const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;button.click();return true})()`);
const burstText=(text,count=20)=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;for(let index=0;index<${count};index++)button.click();return true})()`);
const pressEscape=async()=>{await send("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape"});await send("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape"})};
const observe=async(durationMs)=>{let maxCore=0,maxEffects=0,maxNodes=0,audioCount=0;const end=Date.now()+durationMs;while(Date.now()<end){const sample=await evaluate(`({core:document.querySelectorAll(".game-cube:not(.hit-flyoff),.dodge-wall,.ring-tunnel").length,effects:document.querySelectorAll(".hit-flyoff,.feedback,.reward-effect.is-ring,.dodge-wave-pair,.hit-wave-pool.is-active").length,nodes:document.querySelectorAll("*").length,audio:document.querySelectorAll("audio").length})`);maxCore=Math.max(maxCore,sample.core);maxEffects=Math.max(maxEffects,sample.effects);maxNodes=Math.max(maxNodes,sample.nodes);audioCount=Math.max(audioCount,sample.audio);await delay(35)}return{maxCore,maxEffects,maxNodes,audioCount}};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Page.bringToFront");
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
  assert.equal(await clickText("노래 고르기"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-songs")`,"song menu");
  assert.equal(await clickText("FLICK STRIKE"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"difficulty menu");

  assert.equal(await burstText("게임 시작",24),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"burst game start");
  const initial=await observe(4200);
  assert.ok(initial.maxCore<=3,`burst start created ${initial.maxCore} core objects`);
  assert.equal(initial.audioCount,1,"burst start created duplicate music elements");

  await pressEscape();
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"pause before burst restart");
  assert.equal(await burstText("처음부터 다시",24),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"burst restart");
  const restarted=await observe(4200);
  assert.ok(restarted.maxCore<=3,`burst restart created ${restarted.maxCore} core objects`);
  assert.equal(restarted.audioCount,1,"burst restart created duplicate music elements");

  await pressEscape();
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"pause before main");
  assert.equal(await clickText("메인 메뉴"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"main before tutorial");
  assert.equal(await burstText("체험 튜토리얼",24),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial-intro")`,"tutorial intro");
  assert.equal(await burstText("연습 시작",24),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial")&&!!document.querySelector(".judge-ball")`,"burst tutorial start");
  const tutorial=await observe(2500);
  assert.ok(tutorial.maxCore<=1,`burst tutorial created ${tutorial.maxCore} core objects`);
  assert.equal(tutorial.audioCount,1,"burst tutorial created duplicate music elements");

  await pressEscape();
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial-paused")`,"tutorial pause");
  assert.equal(await clickText("튜토리얼 종료"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"final main cleanup");
  const cleanup=await evaluate(`({objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length,effects:document.querySelectorAll(".hit-flyoff,.feedback,.reward-effect.is-ring,.dodge-wave-pair,.hit-wave-pool.is-active").length,balls:document.querySelectorAll(".judge-ball").length,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime}))})`);
  assert.equal(cleanup.objects,0);
  assert.equal(cleanup.effects,0);
  assert.equal(cleanup.balls,0);
  assert.ok(cleanup.audio.every(item=>item.paused&&item.time===0));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({reentrancy:"burst-start-restart-tutorial",initial,restarted,tutorial,cleanup,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
