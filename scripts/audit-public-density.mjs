import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const durationMs=Number(process.env.DENSITY_AUDIT_MS??35_000);
const level=Math.min(4,Math.max(1,Number(process.env.DENSITY_LEVEL??4)));
const levelLabel=["","쉬움","보통","어려움","매우 어려움"][level];
const expectedMaxCore=level<=2?3:level+1;
const stopOnResult=process.env.DENSITY_STOP_ON_RESULT==="1";
const expectedOutcome=process.env.DENSITY_EXPECT_OUTCOME??"";
const requireMovingTunnelClear=process.env.DENSITY_REQUIRE_MOVING_TUNNEL_CLEAR==="1";
const requireQuarterWallDodge=process.env.DENSITY_REQUIRE_QUARTER_WALL_DODGE==="1";
const trackTitle=process.env.DENSITY_TRACK_TITLE??"CHASING THE SIGNAL";
assert.ok(["FLICK STRIKE","NEON COLLISION","MOONSTEP","CHASING THE SIGNAL"].includes(trackTitle),`unknown track ${trackTitle}`);
const keyByLabel={"↑ 타격":"ArrowUp","↗ 타격":"PageUp","→ 타격":"ArrowRight","↘ 타격":"PageDown","↓ 타격":"ArrowDown","↙ 타격":"End","← 타격":"ArrowLeft","↖ 타격":"Home","위 벽":"ArrowUp","오른쪽 벽":"ArrowRight","아래 벽":"ArrowDown","왼쪽 벽":"ArrowLeft"};
const keyCode={ArrowUp:38,ArrowRight:39,ArrowDown:40,ArrowLeft:37,Home:36,PageUp:33,End:35,PageDown:34};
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
  else if(message.method==="Inspector.targetCrashed")errors.push("Browser renderer process crashed");
  else if(message.method==="Inspector.targetReloadedAfterCrash")errors.push("Browser renderer reloaded after a crash");
});
const evaluate=expression=>send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true}).then(result=>result.result.value);
const waitFor=async(expression,label,attempts=360)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`Timed out waiting for ${label}`)};
const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;button.click();return true})()`);
const press=async(key)=>{const code=keyCode[key]??0,base={key,code:key,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code};await send("Input.dispatchKeyEvent",{type:"keyDown",...base});await send("Input.dispatchKeyEvent",{type:"keyUp",...base})};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable"),send("Performance.enable"),send("Inspector.enable")]);
  await send("Emulation.setDeviceMetricsOverride",{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`(()=>{
    const Native=globalThis.AudioContext||globalThis.webkitAudioContext;
    globalThis.__densitySfx={starts:0,ended:0,active:0,maxActive:0,gains:[],rates:[]};
    if(!Native)return;
    const create=Native.prototype.createBufferSource;
    Native.prototype.createBufferSource=function(){const source=create.call(this),start=source.start,connect=source.connect;let connectedGain=null;source.connect=function(destination,...args){if(destination?.gain)connectedGain=destination.gain;return connect.call(source,destination,...args)};source.start=function(...args){__densitySfx.starts++;__densitySfx.active++;__densitySfx.maxActive=Math.max(__densitySfx.maxActive,__densitySfx.active);__densitySfx.gains.push(connectedGain?.value??null);__densitySfx.rates.push(source.playbackRate.value);source.addEventListener("ended",()=>{__densitySfx.ended++;__densitySfx.active--},{once:true});return start.apply(source,args)};return source};
  })()`});
  await send("Page.bringToFront");
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
  assert.equal(await clickText("노래 고르기"),true);
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(trackTitle)})&&!item.disabled)`,"track choice");
  assert.equal(await clickText(trackTitle),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"difficulty menu");
  assert.equal(await clickText(levelLabel),true);
  assert.equal(await clickText("게임 시작"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"game play");

  const started=performance.now(),samples=[],events=[],queuedBirths=new Map();
  let restarts=0,resultFocusChecks=0,outcome="",lastFeedback="",lastActiveKind="";
  while(performance.now()-started<durationMs){
    const state=await evaluate(`(()=>{const target=document.querySelector(".game-cube[aria-label].is-lit,.dodge-wall[aria-label]"),phase=document.querySelector("main")?.className??"",tunnel=!!document.querySelector(".ring-tunnel[aria-label]"),ringPresent=!!document.querySelector(".ring-tunnel"),wall=target?.classList.contains("dodge-wall")??false,rect=ringPresent||wall?document.querySelector(".arena")?.getBoundingClientRect():null,ringTargets=[...document.querySelectorAll(".ring-tunnel.is-active .tunnel-ring:not(.is-passed):not(.is-missed)")].map(ring=>ring.getBoundingClientRect()).filter(ring=>ring.width>0&&ring.height>0).sort((a,b)=>b.width*b.height-a.width*a.height),ringTarget=ringTargets[0],gapAngles=target?[...target.querySelectorAll(".wall-gap-line")].map(line=>Number(line.style.transform.match(/-?\\d+/)?.[0])):[],wallGap=gapAngles.length===2?{x:gapAngles.includes(180)?-100:100,y:gapAngles.includes(-90)?-100:100}:null,queued=[...document.querySelectorAll('[data-tile-role="queued"]')].map(item=>({id:Number(item.dataset.tileId),kind:item.dataset.tileKind,progress:Number(item.dataset.tileProgress)})),targets=[...document.querySelectorAll(".ring-tunnel,.game-cube:not(.hit-flyoff),.dodge-wall")].map(item=>({id:item.dataset.tileId,role:item.dataset.tileRole,kind:item.dataset.tileKind,className:item.className}));return{label:target?.getAttribute("aria-label")??"",phase,kind:tunnel?"tunnel":wall?"wall":target?"cube":"",ringPresent,arenaCenter:rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2-10}:null,ringTarget:ringTarget?{x:ringTarget.left+ringTarget.width/2,y:ringTarget.top+ringTarget.height/2}:null,wallGap,queued,targets,passedRings:document.querySelectorAll(".ring-tunnel.is-active .tunnel-ring.is-passed").length,feedback:document.querySelector(".feedback")?.textContent??"",hp:Number(document.querySelector(".hp-display")?.getAttribute("aria-valuenow")??0),core:targets.length,withFlyoff:document.querySelectorAll(".ring-tunnel,.game-cube,.dodge-wall").length,hitPools:document.querySelectorAll(".hit-wave-pool.is-active").length,hitWaveRings:document.querySelectorAll(".hit-wave-pool.is-active>i").length,dodgePairs:document.querySelectorAll(".dodge-wave-pair").length,dodgeWaveRings:document.querySelectorAll(".dodge-wave-pair>i").length,nodes:document.querySelectorAll("*").length,score:document.querySelector(".hud > div:first-child strong")?.textContent??"0"}})()`);
    samples.push(state);
    for(const item of state.queued)if(!queuedBirths.has(item.id))queuedBirths.set(item.id,item);
    if(state.kind)lastActiveKind=state.kind;
    if(state.feedback&&state.feedback!==lastFeedback){lastFeedback=state.feedback;events.push({at:Math.round(performance.now()-started),kind:lastActiveKind,feedback:state.feedback,hp:state.hp})}else if(!state.feedback)lastFeedback="";
    if(state.phase.includes("phase-gameover")){
      const result=await evaluate(`(()=>{const dialog=document.querySelector(".result-card[role=dialog]");return{focus:document.activeElement?.textContent?.trim(),name:dialog?.getAttribute("aria-label"),modal:dialog?.getAttribute("aria-modal"),outcome:dialog?.querySelector(".kicker")?.textContent??""}})()`);
      assert.deepEqual({focus:result.focus,name:result.name,modal:result.modal},{focus:"다시 시작",name:"게임 결과",modal:"true"});
      outcome=result.outcome;
      resultFocusChecks++;
      if(stopOnResult)break;
      assert.equal(await clickText("다시 시작"),true);
      restarts++;
      await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"restarted game");
      continue;
    }
    if(state.arenaCenter&&(state.ringPresent||state.kind==="wall")){
      const offset=state.kind==="wall"?state.wallGap??(state.label.startsWith("위")?{x:0,y:100}:state.label.startsWith("오른")?{x:-100,y:0}:state.label.startsWith("아래")?{x:0,y:-100}:{x:100,y:0}):state.ringTarget?{x:state.ringTarget.x-state.arenaCenter.x,y:state.ringTarget.y-state.arenaCenter.y}:{x:0,y:0};
      await send("Input.dispatchMouseEvent",{type:"mouseMoved",x:state.arenaCenter.x+offset.x,y:state.arenaCenter.y+offset.y});
    }
    if(state.label&&state.kind!=="wall"){const key=keyByLabel[state.label];if(key)await press(key)}
    await delay(45);
  }
  const maxCore=Math.max(...samples.map(item=>item.core)),maxCoreTargets=samples.find(item=>item.core===maxCore)?.targets??[],maxWithFlyoff=Math.max(...samples.map(item=>item.withFlyoff)),maxPassedRings=Math.max(...samples.map(item=>item.passedRings)),maxHitPools=Math.max(...samples.map(item=>item.hitPools)),maxHitWaveRings=Math.max(...samples.map(item=>item.hitWaveRings)),hitPoolSamples=samples.filter(item=>item.hitPools>0).length,maxDodgePairs=Math.max(...samples.map(item=>item.dodgePairs)),maxDodgeWaveRings=Math.max(...samples.map(item=>item.dodgeWaveRings)),dodgePairSamples=samples.filter(item=>item.dodgePairs>0).length,maxNodes=Math.max(...samples.map(item=>item.nodes));
  const performanceMetrics=await send("Performance.getMetrics");
  const jsHeapUsed=performanceMetrics.metrics.find(item=>item.name==="JSHeapUsedSize")?.value??0;
  if(expectedOutcome)assert.equal(outcome,expectedOutcome);
  if(requireMovingTunnelClear){assert.ok(level>=3,"moving tunnel clear audit requires difficulty 3 or 4");assert.ok(maxPassedRings>=4,`moving tunnel passed only ${maxPassedRings} rings`)}
  if(requireQuarterWallDodge){assert.equal(level,4,"quarter-wall dodge audit requires difficulty 4");assert.ok(maxDodgePairs>=1,"quarter-wall dodge never triggered its success effect")}
  const lateQueued=[...queuedBirths.values()].filter(item=>item.progress>(item.kind==="tunnel"?-.47:-.19));
  assert.deepEqual(lateQueued,[],`queued targets appeared after their far-depth entry: ${JSON.stringify(lateQueued.slice(0,8))}`);
  assert.ok(maxCore<=expectedMaxCore,`core targets accumulated to ${maxCore}`);
  assert.ok(maxWithFlyoff<=expectedMaxCore+1,`targets plus flyoff accumulated to ${maxWithFlyoff}`);
  assert.ok(maxHitPools<=1,`hit wave pools accumulated to ${maxHitPools}`);
  assert.ok(maxHitWaveRings<=2,`hit wave rings accumulated to ${maxHitWaveRings}`);
  assert.ok(maxDodgePairs<=1,`dodge wave pairs accumulated to ${maxDodgePairs}`);
  assert.ok(maxDodgeWaveRings<=2,`dodge wave rings accumulated to ${maxDodgeWaveRings}`);
  assert.ok(maxNodes<420,`DOM grew to ${maxNodes} nodes`);
  assert.ok(jsHeapUsed<14_000_000,`heap grew to ${Math.round(jsHeapUsed/1e6*100)/100}MB`);

  if(await evaluate(`document.querySelector("main")?.classList.contains("phase-countdown")`))await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"countdown completion");
  if(await evaluate(`document.querySelector("main")?.classList.contains("phase-playing")`)){await press("Escape");await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"pause menu")}
  assert.equal(await clickText("메인 메뉴"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"main cleanup");
  await waitFor(`globalThis.__densitySfx.active===0`,"reward sound cleanup");
  const cleanup=await evaluate(`({objects:document.querySelectorAll(".ring-tunnel,.game-cube,.dodge-wall").length,targets:[...document.querySelectorAll(".ring-tunnel,.game-cube,.dodge-wall")].map(item=>({id:item.dataset.tileId,role:item.dataset.tileRole,className:item.className})),mains:document.querySelectorAll("main").length,effects:document.querySelectorAll(".reward-effect.is-ring,.hit-flyoff,.dodge-wave-pair").length,nodes:document.querySelectorAll("*").length,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime})),sfx:{...globalThis.__densitySfx}})`);
  assert.equal(cleanup.objects,0);
  assert.equal(cleanup.effects,0);
  assert.ok(cleanup.audio.every(item=>item.paused&&item.time===0));
  assert.ok(cleanup.sfx.starts>0,"the density run did not exercise reward audio");
  assert.equal(cleanup.sfx.ended,cleanup.sfx.starts);
  assert.equal(cleanup.sfx.active,0);
  assert.equal(cleanup.sfx.gains.length,cleanup.sfx.starts);
  const minGain=Math.min(...cleanup.sfx.gains),maxGain=Math.max(...cleanup.sfx.gains);
  assert.ok(cleanup.sfx.gains.every(value=>typeof value==="number"&&value>=.9999&&value<=1.2001),`reward gain drifted outside 1–1.2: ${minGain}–${maxGain}`);
  assert.equal(cleanup.sfx.rates.length,cleanup.sfx.starts);
  const minRate=Math.min(...cleanup.sfx.rates),maxRate=Math.max(...cleanup.sfx.rates);
  assert.ok(cleanup.sfx.rates.every(value=>value>=.9399&&value<=1.1751),`reward playback rate drifted outside 0.94–1.175: ${minRate}–${maxRate}`);
  assert.ok(cleanup.sfx.maxActive<=3,`reward audio overlapped ${cleanup.sfx.maxActive} sources`);
  assert.deepEqual(errors,[]);
  const sfxSummary={starts:cleanup.sfx.starts,ended:cleanup.sfx.ended,active:cleanup.sfx.active,maxActive:cleanup.sfx.maxActive,minGain,maxGain,minRate,maxRate};
  console.log(JSON.stringify({track:trackTitle,durationSeconds:Math.round((performance.now()-started)/100)/10,level,outcome,restarts,resultFocusChecks,samples:samples.length,queuedBirths:queuedBirths.size,maxQueuedBirthProgress:Math.max(...[...queuedBirths.values()].map(item=>item.progress)),maxCore,maxCoreTargets,maxWithFlyoff,maxPassedRings,maxHitPools,maxHitWaveRings,hitPoolSamples,maxDodgePairs,maxDodgeWaveRings,dodgePairSamples,maxNodes,heapMB:Math.round(jsHeapUsed/1e4)/100,score:Number(samples.at(-1)?.score??0),events:events.slice(-20),cleanup:{...cleanup,sfx:sfxSummary},errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
