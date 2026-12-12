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
const waitFor=async(expression,label,attempts=400)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`Timed out waiting for ${label}`)};
const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;button.click();return true})()`);
const arenaCenter=()=>evaluate(`(()=>{const rect=document.querySelector(".arena")?.getBoundingClientRect();return rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:null})()`);
const touchPoint=(x,y)=>({x,y,id:1,radiusX:2,radiusY:2,force:1});
const dragRight=async()=>{const center=await arenaCenter();assert.ok(center,"arena center unavailable");await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(center.x,center.y)]});await delay(35);await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[touchPoint(center.x+82,center.y)]});await delay(35);await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]})};
const keyByLabel={"↑ 타격":"ArrowUp","↗ 타격":"PageUp","→ 타격":"ArrowRight","↘ 타격":"PageDown","↓ 타격":"ArrowDown","↙ 타격":"End","← 타격":"ArrowLeft","↖ 타격":"Home"};
const keyCode={ArrowUp:38,ArrowRight:39,ArrowDown:40,ArrowLeft:37,Home:36,PageUp:33,End:35,PageDown:34};
const press=async key=>{const code=keyCode[key],base={key,code:key,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code};await send("Input.dispatchKeyEvent",{type:"keyDown",...base});await send("Input.dispatchKeyEvent",{type:"keyUp",...base})};
const transientState=()=>evaluate(`({balls:document.querySelectorAll(".judge-ball").length,pools:document.querySelectorAll(".hit-wave-pool.is-active").length,rewards:document.querySelectorAll(".reward-effect.is-hit").length,flyoffs:document.querySelectorAll(".hit-flyoff").length,objects:document.querySelectorAll(".ring-tunnel,.game-cube,.dodge-wall").length,recovery:document.querySelector(".recovery-notice")?.textContent??"",lowFx:document.querySelector("main")?.classList.contains("is-low-fx")??false,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime}))})`);
const reloadToIntro=async(label,diagnostic="")=>{const activeRun=await evaluate(`sessionStorage.getItem("flick-strike-active-run-v1")`);assert.ok(activeRun,`${label} did not persist active run marker`);const previousOrigin=await evaluate("performance.timeOrigin");if(diagnostic)await evaluate(`sessionStorage.setItem("flick-strike-last-client-error-v1",${JSON.stringify(diagnostic)})`);await send("Page.reload",{ignoreCache:false});await waitFor(`performance.timeOrigin!==${previousOrigin}&&document.readyState==="complete"`,`${label} navigation`);await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,`${label} intro`);await delay(900);const state=await transientState();assert.deepEqual({balls:state.balls,pools:state.pools,rewards:state.rewards,flyoffs:state.flyoffs,objects:state.objects},{balls:0,pools:0,rewards:0,flyoffs:0,objects:0},`${label} reload restored a stale effect`);assert.ok(state.audio.every(item=>item.paused&&item.time===0),`${label} reload left audio running`);assert.match(state.recovery,/안정 모드가 적용되었습니다/,`${label} recovery notice missing`);if(diagnostic)assert.match(state.recovery,new RegExp(diagnostic),`${label} diagnostic missing`);assert.equal(state.lowFx,true,`${label} reload did not retain recovery rendering`);return state};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
  await send("Page.bringToFront");
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("체험 튜토리얼")&&!item.disabled)`,"main menu");

  assert.equal(await clickText("체험 튜토리얼"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial-intro")`,"tutorial intro");
  assert.equal(await clickText("연습 시작"),true);
  await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")==="→ 타격"`,"tutorial first hit");
  await dragRight();
  await waitFor(`document.querySelector(".feedback")?.textContent==="PERFECT"`,"tutorial feedback");
  const tutorialImpact=await transientState();
  assert.deepEqual({balls:tutorialImpact.balls,pools:tutorialImpact.pools,rewards:tutorialImpact.rewards,flyoffs:tutorialImpact.flyoffs},{balls:1,pools:1,rewards:1,flyoffs:1});
  const tutorialReload=await reloadToIntro("tutorial impact");

  assert.equal(await clickText("노래 고르기"),true);
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("FLICK STRIKE")&&!item.disabled)`,"song menu");
  assert.equal(await clickText("FLICK STRIKE"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"difficulty menu");
  assert.equal(await clickText("게임 시작"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"game play");
  await waitFor(`!!document.querySelector(".game-cube.is-lit[aria-label]")`,"game first hit");
  const label=await evaluate(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")??""`),key=keyByLabel[label];
  assert.ok(key,`no key for ${label}`);await press(key);
  await waitFor(`!!document.querySelector(".feedback")`,"game feedback");
  const gameImpact=await transientState();
  assert.equal(gameImpact.pools,1);assert.equal(gameImpact.rewards,1);assert.equal(gameImpact.flyoffs,1);
  const gameReload=await reloadToIntro("game impact","synthetic-client-error");

  assert.equal(await clickText("노래 고르기"),true);
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("FLICK STRIKE")&&!item.disabled)`,"reloaded song menu");
  assert.equal(await clickText("FLICK STRIKE"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"reloaded difficulty menu");
  assert.equal(await clickText("게임 시작"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"reloaded game play");
  await waitFor(`!!document.querySelector(".game-cube.is-lit[aria-label]")`,"reloaded first hit");
  const nextLabel=await evaluate(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")??""`),nextKey=keyByLabel[nextLabel];
  assert.ok(nextKey,`no key for ${nextLabel}`);await press(nextKey);
  await waitFor(`!!document.querySelector(".feedback")`,"reloaded feedback");
  const firstImpactAfterReload=await transientState();
  assert.equal(firstImpactAfterReload.pools,1);assert.equal(firstImpactAfterReload.rewards,1);assert.equal(firstImpactAfterReload.flyoffs,1);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({reload:"tutorial-and-game-impact-clean",tutorialImpact,tutorialReload,gameImpact,gameReload,firstImpactAfterReload,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
