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
const waitFor=async(expression,label,attempts=240)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`Timed out waiting for ${label}`)};
const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;button.click();return true})()`);
const streamOrientation=async(beta,gamma,frames=8)=>{for(let index=0;index<frames;index++){const jitter=index%2?.002:-.002;await send("DeviceOrientation.setDeviceOrientationOverride",{alpha:0,beta:beta+jitter,gamma:gamma-jitter});await delay(55)}};
const sample=()=>evaluate(`(()=>{const arena=document.querySelector(".arena")?.getBoundingClientRect(),ball=document.querySelector(".judge-ball")?.getBoundingClientRect(),audio=document.querySelector("audio");return{x:arena&&ball?ball.left+ball.width/2-arena.left-arena.width/2:null,y:arena&&ball?ball.top+ball.height/2-arena.top-arena.height/2:null,phase:document.querySelector("main")?.className??"",sensor:document.querySelector(".sensor-state")?.textContent??"",time:audio?.currentTime??0,paused:audio?.paused??true,objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length,effects:document.querySelectorAll(".hit-wave-pool.is-active,.dodge-wave-pair,.reward-effect,.hit-flyoff,.feedback").length}})()`);
const viewportSample=()=>evaluate(`(()=>{const canvas=document.querySelector(".ball-light-trail"),rect=canvas?.getBoundingClientRect();return{width:innerWidth,height:innerHeight,overflowX:document.documentElement.scrollWidth-innerWidth,overflowY:document.documentElement.scrollHeight-innerHeight,canvas:canvas&&rect?{cssWidth:rect.width,cssHeight:rect.height,width:canvas.width,height:canvas.height}:null}})()`);
const pressEscape=async()=>{await send("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape"});await send("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape"})};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Page.bringToFront");
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
  awayTargetId=(await send("Target.createTarget",{url:"about:blank"})).targetId;
  await send("Target.activateTarget",{targetId:target.id});
  await waitFor(`document.visibilityState==="visible"`,"active game tab",80);
  for(const text of ["노래 고르기","FLICK STRIKE","게임 시작"]){assert.equal(await clickText(text),true);await delay(80)}
  await waitFor(`document.querySelector("main")?.classList.contains("phase-countdown")&&!document.querySelector("audio")?.paused`,"countdown start");
  await evaluate(`(()=>{globalThis.__countdownLifecycle=[];document.addEventListener("visibilitychange",()=>{const audio=document.querySelector("audio");globalThis.__countdownLifecycle.push({state:document.visibilityState,time:audio?.currentTime??0,paused:audio?.paused??true,at:performance.now()})})})()`);
  const countdownBeforeHide=await sample();
  await send("Target.activateTarget",{targetId:awayTargetId});
  await waitFor(`document.visibilityState==="hidden"`,"hidden countdown",80);
  await delay(700);
  await send("Target.activateTarget",{targetId:target.id});
  await waitFor(`document.visibilityState==="visible"`,"visible countdown",80);
  const countdownReturned=await sample();
  const countdownEvents=await evaluate(`globalThis.__countdownLifecycle??[]`),countdownHidden=countdownEvents.find(item=>item.state==="hidden"),countdownVisible=countdownEvents.findLast(item=>item.state==="visible");
  assert.match(countdownReturned.phase,/phase-countdown/,"background return skipped the countdown");
  assert.ok(countdownHidden&&countdownVisible,"countdown did not receive both visibility events");
  assert.equal(countdownHidden.paused,true,"countdown music was not paused by the hidden event");
  assert.ok(countdownVisible.time-countdownHidden.time<.12,`countdown music advanced ${(countdownVisible.time-countdownHidden.time).toFixed(3)}s while hidden`);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")&&!!document.querySelector(".judge-ball")`,"game play");

  await streamOrientation(20,-10,9);
  const center=await sample();
  await streamOrientation(20,3,8);
  const moved=await sample();
  assert.ok(center&&moved&&moved.x>center.x+38,`sensor did not move before rotation: ${JSON.stringify({center,moved})}`);

  await send("Emulation.setDeviceMetricsOverride",{width:844,height:390,deviceScaleFactor:3,mobile:true});
  await evaluate(`window.dispatchEvent(new Event("orientationchange"))`);
  await delay(180);
  const landscape=await sample(),landscapeViewport=await viewportSample();
  assert.ok(landscape&&Math.abs(landscape.x)<4&&Math.abs(landscape.y+10)<4,`landscape rotation did not recenter input: ${JSON.stringify(landscape)}`);
  assert.deepEqual({width:landscapeViewport.width,height:landscapeViewport.height,overflowX:landscapeViewport.overflowX,overflowY:landscapeViewport.overflowY},{width:844,height:390,overflowX:0,overflowY:0},`landscape viewport overflowed: ${JSON.stringify(landscapeViewport)}`);
  assert.ok(landscapeViewport.canvas&&Math.abs(landscapeViewport.canvas.width-landscapeViewport.canvas.cssWidth*1.5)<=2&&Math.abs(landscapeViewport.canvas.height-landscapeViewport.canvas.cssHeight*1.5)<=2,`landscape trail canvas did not resize at its capped DPR: ${JSON.stringify(landscapeViewport.canvas)}`);
  await delay(280);
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await evaluate(`window.dispatchEvent(new Event("orientationchange"))`);
  await delay(180);
  const rotated=await sample(),portraitViewport=await viewportSample();
  assert.ok(rotated&&Math.abs(rotated.x)<4&&Math.abs(rotated.y+10)<4,`portrait rotation did not recenter input: ${JSON.stringify(rotated)}`);
  assert.deepEqual({width:portraitViewport.width,height:portraitViewport.height,overflowX:portraitViewport.overflowX,overflowY:portraitViewport.overflowY},{width:390,height:844,overflowX:0,overflowY:0},`portrait viewport overflowed: ${JSON.stringify(portraitViewport)}`);
  assert.ok(portraitViewport.canvas&&Math.abs(portraitViewport.canvas.width-portraitViewport.canvas.cssWidth*1.5)<=2&&Math.abs(portraitViewport.canvas.height-portraitViewport.canvas.cssHeight*1.5)<=2,`portrait trail canvas did not resize at its capped DPR: ${JSON.stringify(portraitViewport.canvas)}`);
  await streamOrientation(23,-7,2);
  await streamOrientation(11,-7,8);
  await waitFor(`(()=>{const arena=document.querySelector(".arena")?.getBoundingClientRect(),ball=document.querySelector(".judge-ball")?.getBoundingClientRect();return !!arena&&!!ball&&ball.top+ball.height/2-arena.top-arena.height/2<${center.y-28}})()`,`sensor recalibration after rotation`);
  const afterRotation=await sample();
  assert.ok(afterRotation&&afterRotation.y<center.y-28,`sensor did not recalibrate after rotation: ${JSON.stringify(afterRotation)}`);

  await pressEscape();
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"manual pause");
  const manuallyPaused=await sample();
  assert.ok(manuallyPaused?.paused,"music continued through manual pause");

  await send("Target.activateTarget",{targetId:awayTargetId});
  await waitFor(`document.visibilityState==="hidden"`,"hidden paused game",80);
  await delay(650);
  await send("Target.activateTarget",{targetId:target.id});
  await waitFor(`document.visibilityState==="visible"`,"visible paused game",80);
  const returnedPaused=await sample();
  assert.match(returnedPaused?.phase??"",/phase-paused/,"background return escaped the pause menu");
  assert.ok(returnedPaused?.paused,"background return restarted paused music");
  assert.ok(Math.abs((returnedPaused?.time??0)-(manuallyPaused?.time??0))<.12,"paused music advanced while hidden");
  assert.equal(returnedPaused?.effects,0,"transient effects survived pause and backgrounding");

  assert.equal(await clickText("계속하기"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")&&!document.querySelector("audio")?.paused`,"manual resume");
  const resumed=await sample();
  await delay(500);
  const advanced=await sample();
  assert.ok(advanced&&resumed&&advanced.time-resumed.time>.3&&advanced.time-resumed.time<.75,`music did not resume coherently: ${JSON.stringify({resumed,advanced})}`);
  assert.ok(advanced&&Math.abs(advanced.x)<4&&Math.abs(advanced.y+10)<4,"resume did not recenter the ball");

  await streamOrientation(18,-6,2);
  await streamOrientation(18,10,12);
  await waitFor(`(()=>{const arena=document.querySelector(".arena")?.getBoundingClientRect(),ball=document.querySelector(".judge-ball")?.getBoundingClientRect();return !!arena&&!!ball&&ball.left+ball.width/2-arena.left-arena.width/2>${advanced.x+32}})()`,`sensor recovery after pause`);
  const recovered=await sample();
  assert.ok(recovered&&recovered.x>advanced.x+32,`sensor did not recover after pause lifecycle: ${JSON.stringify(recovered)}`);

  await pressEscape();
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"final pause");
  assert.equal(await clickText("메인 메뉴"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"main cleanup");
  const cleanup=await evaluate(`({objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length,effects:document.querySelectorAll(".hit-wave-pool.is-active,.dodge-wave-pair,.reward-effect,.hit-flyoff,.feedback").length,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime}))})`);
  assert.equal(cleanup.objects,0);
  assert.equal(cleanup.effects,0);
  assert.ok(cleanup.audio.every(item=>item.paused&&item.time===0));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({inputLifecycle:"countdown-viewport-rotation-pause-background-resume",countdownBeforeHide,countdownHidden,countdownVisible,countdownReturned,center,moved,landscape,landscapeViewport,rotated,portraitViewport,afterRotation,manuallyPaused,returnedPaused,resumed,advanced,recovered,cleanup,errors}));
}finally{
  await send("DeviceOrientation.clearDeviceOrientationOverride").catch(()=>{});
  if(awayTargetId)await send("Target.closeTarget",{targetId:awayTargetId}).catch(()=>{});
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
