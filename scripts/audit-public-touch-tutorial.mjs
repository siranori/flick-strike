import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const viewportWidth=Number(process.env.TOUCH_AUDIT_WIDTH??390);
const viewportHeight=Number(process.env.TOUCH_AUDIT_HEIGHT??844);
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
const arenaCenter=()=>evaluate(`(()=>{const rect=document.querySelector(".arena")?.getBoundingClientRect();return rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:null})()`);
const touchPoint=(x,y,id=1)=>({x,y,id,radiusX:2,radiusY:2,force:1});
const dragUntil=async(dx,dy,expression,label,attempts=120)=>{
  const center=await arenaCenter();
  assert.ok(center,"arena center was not found");
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(center.x,center.y)]});
  try{
    for(let attempt=0;attempt<attempts;attempt++){
      await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[touchPoint(center.x+dx,center.y+dy)]});
      if(await evaluate(expression).catch(()=>false))return;
      await delay(55);
    }
    throw new Error(`Timed out dragging while waiting for ${label}`);
  }finally{
    await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]}).catch(()=>{});
  }
};
const fastDragUntil=async(dx,dy,expression,label,attempts=120)=>{
  const center=await arenaCenter();
  assert.ok(center,"arena center was not found");
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(center.x,center.y)]});
  try{
    for(let attempt=0;attempt<attempts;attempt++){
      await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[touchPoint(center.x-dx*.8,center.y-dy*.8)]});
      await delay(20);
      await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[touchPoint(center.x+dx,center.y+dy)]});
      await delay(20);
      if(await evaluate(expression).catch(()=>false))return;
    }
  }finally{
    await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]}).catch(()=>{});
  }
  const diagnostics=await evaluate(`({phase:document.querySelector("main")?.className??"",target:document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")??"",feedback:document.querySelector(".feedback")?.textContent??"",guide:document.querySelector(".tutorial-visual-guide")?.className??""})`).catch(()=>null);
  throw new Error(`Timed out fast-dragging while waiting for ${label}: ${JSON.stringify(diagnostics)}`);
};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Emulation.setDeviceMetricsOverride",{width:viewportWidth,height:viewportHeight,deviceScaleFactor:3,mobile:true});
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:2});
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("체험 튜토리얼")&&!item.disabled)`,"tutorial button");
  assert.equal(await evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes("체험 튜토리얼"));button?.click();return!!button})()`),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial-intro")`,"tutorial overview");
  assert.equal(await clickText("연습 시작"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial")`,"tutorial practice");
  assert.equal(await evaluate(`document.querySelector(".tutorial-live-panel")===null`),true,"retired tutorial header returned");
  const tutorialCenter=await arenaCenter();
  assert.ok(tutorialCenter,"tutorial arena center was not found");
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(tutorialCenter.x,tutorialCenter.y)]});
  await delay(60);
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial-paused")`,"tutorial tap pause");
  assert.equal(await clickText("계속 연습"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial")`,"tutorial resume");

  await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")==="→ 타격"`,"touch hit window");
  await dragUntil(82,0,`document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")==="← 타격"`,"left hit tutorial",80);
  const resetCenter=await arenaCenter();
  assert.ok(resetCenter,"tutorial reset center was not found");
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(resetCenter.x,resetCenter.y)]});
  await delay(55);
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial-paused")`,"post-hit tutorial pause");
  assert.equal(await clickText("튜토리얼 종료"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"post-hit tutorial exit");
  const resetState=await evaluate(`({balls:document.querySelectorAll(".judge-ball").length,trails:document.querySelectorAll(".ball-light-trail").length,transients:document.querySelectorAll(".hit-wave-pool.is-active,.dodge-wave-pair,.reward-effect.is-ring,.hit-flyoff").length})`);
  assert.deepEqual(resetState,{balls:0,trails:0,transients:0},"tutorial exit left a ball or hit afterimage behind");
  assert.equal(await clickText("체험 튜토리얼"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial-intro")`,"reopened tutorial overview");
  assert.equal(await clickText("연습 시작"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial")`,"restarted tutorial practice");
  await waitFor(`document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")==="→ 타격"`,"clean restarted first target");
  const restartState=await evaluate(`({balls:document.querySelectorAll(".judge-ball").length,trails:document.querySelectorAll(".ball-light-trail").length,transients:document.querySelectorAll(".hit-wave-pool.is-active,.dodge-wave-pair,.reward-effect.is-ring,.hit-flyoff").length,label:document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")??""})`);
  assert.deepEqual(restartState,{balls:1,trails:0,transients:0,label:"→ 타격"},"tutorial restart did not begin from one clean ball");
  await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")==="→ 타격"`,"restarted touch hit window");
  await dragUntil(82,0,`document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")==="← 타격"`,"restarted left hit tutorial",80);
  await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")==="← 타격"`,"left hit window");
  await dragUntil(-82,0,`document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")==="↑ 타격"`,"up hit tutorial",80);
  await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")==="↑ 타격"`,"up hit window");
  await dragUntil(0,-82,`document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")==="↓ 타격"`,"down hit tutorial",80);
  await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")==="↓ 타격"`,"down hit window");
  await dragUntil(0,82,`document.querySelector(".tutorial-visual-guide")?.classList.contains("is-strong")`,"strong hit tutorial",80);
  await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")==="→ 타격"`,"strong hit window");
  await fastDragUntil(110,0,`document.querySelector(".tutorial-visual-guide")?.classList.contains("guide-ring")`,"ring tutorial",360);
  await waitFor(`document.querySelector(".ring-tunnel")?.getAttribute("aria-label")==="링 통과"`,"accessible ring tunnel");
  assert.equal(await evaluate(`document.querySelector(".ring-tunnel")?.getAttribute("aria-label")`),"링 통과");
  await dragUntil(0,-68,`document.querySelector(".tutorial-visual-guide")?.classList.contains("guide-wall")`,"wall tutorial",120);
  await dragUntil(104,0,`document.querySelector(".tutorial-complete")?.textContent.includes("실전")`,"tutorial completion",120);
  await delay(800);
  const state=await evaluate(`({complete:!!document.querySelector(".tutorial-complete"),transients:document.querySelectorAll(".hit-wave-pool.is-active,.dodge-wave-pair,.reward-effect.is-ring,.hit-flyoff").length,scrollX:document.documentElement.scrollWidth-innerWidth,scrollY:document.documentElement.scrollHeight-innerHeight})`);
  assert.equal(state.complete,true);
  assert.equal(await evaluate(`document.activeElement?.textContent?.trim()`),"노래 고르기");
  assert.equal(state.transients,0);
  assert.ok(state.scrollX<=1&&state.scrollY<=1,`touch play scrolled the page ${state.scrollX}×${state.scrollY}`);

  assert.equal(await clickText("노래 고르기"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-songs")`,"song menu");
  assert.equal(await clickText("NEON COLLISION"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"difficulty menu");
  assert.equal(await clickText("게임 시작"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"game play");
  const center=await arenaCenter();
  assert.ok(center,"playing arena center was not found");
  await evaluate(`(()=>{globalThis.__touchControlEvents=[];for(const type of ["pointerdown","pointermove","pointerup","pointercancel","gotpointercapture","lostpointercapture","click"])document.querySelector("main")?.addEventListener(type,event=>__touchControlEvents.push({type,id:event.pointerId,x:event.clientX,y:event.clientY,pointerType:event.pointerType,isPrimary:event.isPrimary,trusted:event.isTrusted,target:event.target?.className??event.target?.tagName,text:event.target?.textContent?.slice(0,24)}),true)})()`);
  const ballOffset=()=>evaluate(`(()=>{const arena=document.querySelector(".arena")?.getBoundingClientRect(),ball=document.querySelector(".judge-ball")?.getBoundingClientRect();return arena&&ball?{x:ball.left+ball.width/2-arena.left-arena.width/2,y:ball.top+ball.height/2-arena.top-arena.height/2}:null})()`);
  const multiTouchFrom=await ballOffset();
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(center.x,center.y,1),touchPoint(center.x+28,center.y+18,2)]});
  await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[touchPoint(center.x,center.y,1),touchPoint(center.x-120,center.y+145,2)]});
  await delay(150);
  const multiTouchTo=await ballOffset();
  assert.ok(multiTouchFrom&&multiTouchTo,"ball offset was unavailable during multi-touch audit");
  assert.ok(Math.abs(multiTouchTo.x-multiTouchFrom.x)<3&&Math.abs(multiTouchTo.y-multiTouchFrom.y)<3,`secondary touch moved the ball: ${JSON.stringify({from:multiTouchFrom,to:multiTouchTo})}`);
  assert.equal(await evaluate(`document.querySelector("main")?.classList.contains("phase-playing")`),true,"secondary touch paused the game");
  await send("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});
  await waitFor(`(()=>{const arena=document.querySelector(".arena")?.getBoundingClientRect(),ball=document.querySelector(".judge-ball")?.getBoundingClientRect();if(!arena||!ball)return false;const x=ball.left+ball.width/2-arena.left-arena.width/2,y=ball.top+ball.height/2-arena.top-arena.height/2;return Math.abs(x)<3&&Math.abs(y+10)<3})()`,"ball recenter after multi-touch cancellation",80);
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(center.x,center.y)]});
  await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[touchPoint(center.x+90,center.y)]});
  await waitFor(`(()=>{const arena=document.querySelector(".arena")?.getBoundingClientRect(),ball=document.querySelector(".judge-ball")?.getBoundingClientRect();return!!arena&&!!ball&&ball.left+ball.width/2-arena.left-arena.width/2>35})()`,"ball movement before touch cancellation");
  const cancelledFrom=await ballOffset();
  await send("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});
  await waitFor(`(()=>{const arena=document.querySelector(".arena")?.getBoundingClientRect(),ball=document.querySelector(".judge-ball")?.getBoundingClientRect();if(!arena||!ball)return false;const x=ball.left+ball.width/2-arena.left-arena.width/2,y=ball.top+ball.height/2-arena.top-arena.height/2;return Math.abs(x)<3&&Math.abs(y+10)<3})()`,"ball recenter after touch cancellation",80);
  const cancelledTo=await ballOffset();
  assert.equal(await evaluate(`document.querySelector("main")?.classList.contains("phase-playing")`),true,"touch cancellation paused the game");
  await waitFor(`!!document.querySelector(".game-cube[aria-label]")`,"first live cube");
  const startingLabel=await evaluate(`document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")`);
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(center.x,center.y)]});
  await waitFor(`document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")!==${JSON.stringify(startingLabel)}`,"object promotion during held tap");
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"promotion-spanning tap pause");
  assert.equal(await clickText("계속하기"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"resume after promotion tap");
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(center.x,center.y)]});
  await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[touchPoint(center.x+82,center.y)]});
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await delay(120);
  assert.equal(await evaluate(`document.querySelector("main")?.classList.contains("phase-playing")`),true,"a drag paused the game");
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(center.x,center.y)]});
  await delay(80);
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  try{await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"tap pause",60)}catch{const diagnostics=await evaluate(`({phase:document.querySelector("main")?.className,events:globalThis.__touchControlEvents})`);assert.fail(`tap did not pause: ${JSON.stringify(diagnostics)}`)}
  assert.equal(await clickText("계속하기"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"touch resume");
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(center.x,center.y)]});
  await delay(80);
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"second tap pause");
  assert.equal(await clickText("메인 메뉴"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"touch menu cleanup");
  const cleanup=await evaluate(`({objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime}))})`);
  assert.equal(cleanup.objects,0);
  assert.ok(cleanup.audio.every(item=>item.paused&&item.time===0));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({touchTutorial:"complete",viewport:`${viewportWidth}×${viewportHeight}`,tutorialPaused:true,tutorialResetClean:true,resetState,restartState,secondaryTouchIgnored:{from:multiTouchFrom,to:multiTouchTo},touchCancelRecenter:{from:cancelledFrom,to:cancelledTo},promotionTapPaused:true,dragStayedPlaying:true,tapPaused:true,resumed:true,cleanup,...state,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
