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
const keyCode={ArrowUp:38,ArrowRight:39,ArrowDown:40,ArrowLeft:37,Home:36,PageUp:33,End:35,PageDown:34,Escape:27};
const keyByLabel={"↑ 타격":"ArrowUp","↗ 타격":"PageUp","→ 타격":"ArrowRight","↘ 타격":"PageDown","↓ 타격":"ArrowDown","↙ 타격":"End","← 타격":"ArrowLeft","↖ 타격":"Home"};
const press=async key=>{const code=keyCode[key]??0,base={key,code:key,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code};await send("Input.dispatchKeyEvent",{type:"keyDown",...base});await send("Input.dispatchKeyEvent",{type:"keyUp",...base})};
const touchPoint=(x,y)=>({x,y,radiusX:1,radiusY:1,force:1,id:1});
const arenaCenter=()=>evaluate(`(()=>{const rect=document.querySelector(".arena")?.getBoundingClientRect();return rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:null})()`);
const drag=async(dx,dy)=>{const center=await arenaCenter();assert.ok(center,"arena center unavailable");await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(center.x,center.y)]});await delay(35);await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[touchPoint(center.x+dx,center.y+dy)]});await delay(35);await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]})};
const tapArena=async()=>{const center=await arenaCenter();assert.ok(center,"arena center unavailable");await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(center.x,center.y)]});await delay(55);await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]})};
const cleanupState=()=>evaluate(`({balls:document.querySelectorAll(".judge-ball").length,trails:document.querySelectorAll(".ball-light-trail").length,objects:document.querySelectorAll(".ring-tunnel,.game-cube,.dodge-wall").length,effects:document.querySelectorAll(".hit-wave-pool.is-active,.reward-effect,.hit-flyoff,.dodge-wave-pair,.feedback").length,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime}))})`);

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable"),send("Performance.enable")]);
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`(()=>{const Native=globalThis.AudioContext||globalThis.webkitAudioContext;globalThis.__sessionSfx={decodes:0,starts:0,ended:0,active:0,maxActive:0};if(!Native)return;const decode=Native.prototype.decodeAudioData;Native.prototype.decodeAudioData=function(...args){__sessionSfx.decodes++;return decode.apply(this,args)};const create=Native.prototype.createBufferSource;Native.prototype.createBufferSource=function(){const source=create.call(this),start=source.start;source.start=function(...args){__sessionSfx.starts++;__sessionSfx.active++;__sessionSfx.maxActive=Math.max(__sessionSfx.maxActive,__sessionSfx.active);source.addEventListener("ended",()=>{__sessionSfx.ended++;__sessionSfx.active--},{once:true});return start.apply(source,args)};return source}})()`});
  await send("Page.bringToFront");
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");

  const tracks=["FLICK STRIKE","MOONSTEP","CHASING THE SIGNAL"],cycles=[];
  let maxNodes=0,maxCore=0,maxEffects=0;
  for(const track of tracks){
    assert.equal(await clickText("체험 튜토리얼"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial-intro")`,"tutorial intro");
    assert.equal(await clickText("연습 시작"),true);
    await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")==="→ 타격"`,"tutorial first hit");
    await drag(82,0);
    await waitFor(`document.querySelector(".feedback")?.textContent==="PERFECT"`,"tutorial first feedback");
    const tutorialEffect=await evaluate(`({balls:document.querySelectorAll(".judge-ball").length,pools:document.querySelectorAll(".hit-wave-pool.is-active").length,rewards:document.querySelectorAll(".reward-effect.is-hit").length,flyoffs:document.querySelectorAll(".hit-flyoff").length,nodes:document.querySelectorAll("*").length})`);
    assert.equal(tutorialEffect.balls,1);assert.ok(tutorialEffect.pools<=1);assert.ok(tutorialEffect.rewards<=1);assert.ok(tutorialEffect.flyoffs<=1);
    maxNodes=Math.max(maxNodes,tutorialEffect.nodes);maxEffects=Math.max(maxEffects,tutorialEffect.pools+tutorialEffect.rewards+tutorialEffect.flyoffs);
    await waitFor(`document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")==="← 타격"`,"tutorial second target");
    await tapArena();
    await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial-paused")`,"tutorial pause");
    assert.equal(await clickText("튜토리얼 종료"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"tutorial cleanup");
    const afterTutorial=await cleanupState();
    assert.deepEqual({balls:afterTutorial.balls,trails:afterTutorial.trails,objects:afterTutorial.objects,effects:afterTutorial.effects},{balls:0,trails:0,objects:0,effects:0});

    assert.equal(await clickText("노래 고르기"),true);
    await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(track)})&&!item.disabled)`,`${track} choice`);
    assert.equal(await clickText(track),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"difficulty menu");
    assert.equal(await clickText("보통"),true);
    assert.equal(await clickText("게임 시작"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,`${track} play`);
    for(let hits=0;hits<3;hits++){
      await waitFor(`!!document.querySelector(".game-cube.is-lit[aria-label]")`,`${track} hit ${hits+1}`);
      const state=await evaluate(`(()=>{const target=document.querySelector(".game-cube.is-lit[aria-label]");return{label:target?.getAttribute("aria-label")??"",core:document.querySelectorAll(".ring-tunnel,.game-cube:not(.hit-flyoff),.dodge-wall").length,effects:document.querySelectorAll(".hit-wave-pool.is-active,.reward-effect,.hit-flyoff,.dodge-wave-pair,.feedback").length,nodes:document.querySelectorAll("*").length}})()`);
      maxCore=Math.max(maxCore,state.core);maxEffects=Math.max(maxEffects,state.effects);maxNodes=Math.max(maxNodes,state.nodes);
      const key=keyByLabel[state.label];assert.ok(key,`no key for ${track} target ${state.label}`);await press(key);
      await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")!==${JSON.stringify(state.label)}`,`${track} hit ${hits+1} advance`);
    }
    await press("Escape");
    await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"game pause");
    assert.equal(await clickText("처음부터 다시"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"game restart");
    await waitFor(`!!document.querySelector(".game-cube.is-lit[aria-label]")`,"restarted target");
    const label=await evaluate(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")??""`),key=keyByLabel[label];
    assert.ok(key,`no key for restarted target ${label}`);await press(key);
    await press("Escape");
    await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"restarted pause");
    assert.equal(await clickText("메인 메뉴"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"game cleanup");
    await waitFor(`globalThis.__sessionSfx.active===0`,"session sound cleanup");
    const afterGame=await cleanupState();
    assert.equal(afterGame.objects,0);assert.equal(afterGame.effects,0);assert.ok(afterGame.audio.every(item=>item.paused&&item.time===0));
    cycles.push({track,tutorialEffect,afterTutorial,afterGame});
  }

  const metrics=await send("Performance.getMetrics"),heap=metrics.metrics.find(item=>item.name==="JSHeapUsedSize")?.value??0,sfx=await evaluate(`({...globalThis.__sessionSfx})`);
  assert.equal(sfx.decodes,3,"reward sounds were decoded again across repeated sessions");
  assert.equal(sfx.starts,sfx.ended);assert.equal(sfx.active,0);assert.ok(sfx.maxActive<=3);assert.ok(maxCore<=3);assert.ok(maxEffects<=5);assert.ok(maxNodes<300);assert.ok(heap<8_000_000);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({sessionStress:"complete",cycles:cycles.map(item=>({track:item.track,tutorialEffect:item.tutorialEffect,cleanup:{tutorial:item.afterTutorial,game:item.afterGame}})),maxCore,maxEffects,maxNodes,heapMB:Math.round(heap/1e4)/100,sfx,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
