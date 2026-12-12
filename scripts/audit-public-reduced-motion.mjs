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
const waitFor=async(expression,label,attempts=300)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`Timed out waiting for ${label}`)};
const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;button.click();return true})()`);

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  await send("Page.navigate",{url});
  await waitFor(`!!document.querySelector(".neon-road")&&!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"reduced-motion menu");

  const styles=await evaluate(`(()=>{
    const arena=document.querySelector(".arena");
    const fixture=document.createElement("div");
    fixture.innerHTML='<div class="hit-wave-pool"></div><div class="reward-effect"></div><div class="hit-flyoff"></div><div class="countdown"><b>3</b></div><div class="feedback good">PERFECT</div><div class="tutorial-wall-cue"><em>→</em></div>';
    arena.append(...fixture.children);
    const road=getComputedStyle(document.querySelector(".neon-road"));
    const wave=getComputedStyle(arena.querySelector(".hit-wave-pool"));
    const reward=getComputedStyle(arena.querySelector(".reward-effect"));
    const flyoff=getComputedStyle(arena.querySelector(".hit-flyoff"));
    const countdown=getComputedStyle(arena.querySelector(".countdown b"));
    const feedback=getComputedStyle(arena.querySelector(".feedback"));
    const tutorialCue=getComputedStyle(arena.querySelector(".tutorial-wall-cue em"));
    const result={roadAnimation:road.animationName,waveDisplay:wave.display,rewardDisplay:reward.display,flyoffDuration:flyoff.animationDuration,countdownAnimation:countdown.animationName,feedbackAnimation:feedback.animationName,tutorialCueAnimation:tutorialCue.animationName};
    arena.querySelectorAll(".hit-wave-pool,.reward-effect,.hit-flyoff,.countdown,.feedback,.tutorial-wall-cue").forEach(item=>item.remove());
    return result;
  })()`);
  assert.equal(styles.roadAnimation,"none");
  assert.equal(styles.waveDisplay,"none");
  assert.equal(styles.rewardDisplay,"none");
  assert.equal(styles.flyoffDuration,"0.12s");
  assert.equal(styles.countdownAnimation,"none");
  assert.equal(styles.feedbackAnimation,"none");
  assert.equal(styles.tutorialCueAnimation,"none");

  assert.equal(await clickText("노래 고르기"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-songs")`,"song menu");
  assert.equal(await clickText("FLICK STRIKE"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"difficulty menu");
  assert.equal(await clickText("게임 시작"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"game play");
  await waitFor(`[...document.querySelectorAll("audio")].some(item=>!item.paused&&item.currentTime>.15)`,"music progress");
  await waitFor(`document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length>0`,"game object");
  const playing=await evaluate(`({music:[...document.querySelectorAll("audio")].find(item=>!item.paused)?.currentTime??0,objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length})`);
  assert.ok(playing.music>.15);
  assert.ok(playing.objects>0);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({reducedMotion:"complete",styles,playing,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
