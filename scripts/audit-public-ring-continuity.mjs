import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const timeoutMs=Number(process.env.RING_CONTINUITY_AUDIT_MS??25_000);
const cpuThrottle=Math.max(1,Number(process.env.RING_CPU_THROTTLE??1));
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
const waitFor=async(expression,label,attempts=360)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`Timed out waiting for ${label}`)};
const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;button.click();return true})()`);
const keyByLabel={"↑ 타격":"ArrowUp","↗ 타격":"PageUp","→ 타격":"ArrowRight","↘ 타격":"PageDown","↓ 타격":"ArrowDown","↙ 타격":"End","← 타격":"ArrowLeft","↖ 타격":"Home"};
const keyCode={ArrowUp:38,ArrowRight:39,ArrowDown:40,ArrowLeft:37,Home:36,PageUp:33,End:35,PageDown:34};
const press=async key=>{const code=keyCode[key]??0,base={key,code:key,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code};await send("Input.dispatchKeyEvent",{type:"keyDown",...base});await send("Input.dispatchKeyEvent",{type:"keyUp",...base})};
const frameState=`(()=>{const measure=selector=>{const layer=document.querySelector(selector),rings=layer?[...layer.querySelectorAll(".tunnel-ring")]:[];return layer?{opacity:Number(getComputedStyle(layer).opacity),rings:rings.map(ring=>{const rect=ring.getBoundingClientRect();return{x:rect.left+rect.width/2,y:rect.top+rect.height/2,w:rect.width,h:rect.height,opacity:Number(getComputedStyle(ring).opacity)}})}:null};const main=document.querySelector("main"),cube=document.querySelector(".game-cube[aria-label].is-lit"),arena=document.querySelector(".arena")?.getBoundingClientRect();return{phase:main?.className??"",label:cube?.getAttribute("aria-label")??"",queued:measure(".ring-tunnel.is-queued"),active:measure(".ring-tunnel.is-active"),ringLayers:document.querySelectorAll(".ring-tunnel").length,arena:arena?{x:arena.left+arena.width/2,y:arena.top+arena.height/2}:null}})()`;

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
  await send("Emulation.setCPUThrottlingRate",{rate:cpuThrottle});
  await send("Page.bringToFront");
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
  assert.equal(await clickText("노래 고르기"),true);
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("MOONSTEP")&&!item.disabled)`,"track choice");
  assert.equal(await clickText("MOONSTEP"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"difficulty menu");
  assert.equal(await clickText("매우 어려움"),true);
  assert.equal(await clickText("게임 시작"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"game play");

  const started=performance.now(),samples=[];
  let firstQueued=null,lastQueued=null,promotion=null,maxLayers=0;
  while(performance.now()-started<timeoutMs&&!promotion){
    const state=await evaluate(frameState);
    samples.push(state);maxLayers=Math.max(maxLayers,state.ringLayers);
    if(state.phase.includes("phase-gameover")){assert.equal(await clickText("다시 시작"),true);await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"restart");lastQueued=null;continue}
    if(state.queued){if(!firstQueued&&state.arena)firstQueued={...state.queued,arena:state.arena};lastQueued=state.queued}
    if(lastQueued&&state.active&&!state.queued){
      const deltas=state.active.rings.map((ring,index)=>{const before=lastQueued.rings[index];return{center:Math.hypot(ring.x-before.x,ring.y-before.y),size:Math.max(Math.abs(ring.w-before.w),Math.abs(ring.h-before.h)),ratio:Math.max(ring.w/before.w,before.w/ring.w,ring.h/before.h,before.h/ring.h)}});
      promotion={deltas,queuedOpacity:lastQueued.opacity,activeOpacity:state.active.opacity};
      break;
    }
    const key=keyByLabel[state.label];if(key)await press(key);
    await delay(12);
  }

  assert.ok(firstQueued,"did not observe the queued ring entering from depth");
  assert.ok(promotion,"did not observe a queued ring becoming active");
  const initialCenter=Math.max(...firstQueued.rings.map(ring=>Math.hypot(ring.x-firstQueued.arena.x,ring.y-firstQueued.arena.y))),initialSize=Math.max(...firstQueued.rings.map(ring=>Math.max(ring.w,ring.h)));
  assert.ok(firstQueued.opacity<=.2,`queued ring first appeared at ${firstQueued.opacity.toFixed(2)} opacity`);
  assert.ok(initialCenter<20,`queued ring first appeared ${initialCenter.toFixed(1)}px from the vanishing point`);
  assert.ok(initialSize<60,`queued ring first appeared ${initialSize.toFixed(1)}px wide instead of in the distance`);
  const maxCenter=Math.max(...promotion.deltas.map(item=>item.center)),maxSize=Math.max(...promotion.deltas.map(item=>item.size)),maxRatio=Math.max(...promotion.deltas.map(item=>item.ratio));
  assert.ok(maxCenter<18,`ring center jumped ${maxCenter.toFixed(1)}px at promotion`);
  assert.ok(maxSize<18,`ring size jumped ${maxSize.toFixed(1)}px at promotion`);
  assert.ok(maxRatio<1.12,`ring scale jumped ${maxRatio.toFixed(3)}× at promotion`);
  assert.ok(Math.abs(promotion.activeOpacity-promotion.queuedOpacity)<.06,`ring layer opacity jumped ${promotion.queuedOpacity.toFixed(2)}→${promotion.activeOpacity.toFixed(2)}`);
  assert.ok(maxLayers<=2,`ring layers accumulated to ${maxLayers}`);
  assert.deepEqual(errors,[]);

  if(await evaluate(`document.querySelector("main")?.classList.contains("phase-playing")`)){await press("Escape");await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"pause menu")}
  assert.equal(await clickText("메인 메뉴"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"cleanup");
  const cleanup=await evaluate(`({rings:document.querySelectorAll(".ring-tunnel").length,objects:document.querySelectorAll(".ring-tunnel,.game-cube,.dodge-wall").length,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime}))})`);
  assert.equal(cleanup.rings,0);assert.equal(cleanup.objects,0);assert.ok(cleanup.audio.every(item=>item.paused&&item.time===0));
  console.log(JSON.stringify({ringEntry:"distant",cpuThrottle,initialOpacity:firstQueued.opacity,initialCenterPx:Math.round(initialCenter*100)/100,initialSizePx:Math.round(initialSize*100)/100,ringPromotion:"continuous",samples:samples.length,maxCenterPx:Math.round(maxCenter*100)/100,maxSizePx:Math.round(maxSize*100)/100,maxScaleRatio:Math.round(maxRatio*1000)/1000,maxLayers,cleanup,errors}));
}finally{
  await send("Emulation.setCPUThrottlingRate",{rate:1}).catch(()=>{});
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
