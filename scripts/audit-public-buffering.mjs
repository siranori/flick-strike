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
const snapshot=()=>evaluate(`(()=>{const audio=document.querySelector("audio"),targets=[...document.querySelectorAll("[data-tile-id][data-tile-role]")].map(item=>{const match=item.style.transform.match(/translateZ\\((-?[\\d.]+)px\\)/);return{id:item.dataset.tileId,role:item.dataset.tileRole,progress:Number(item.dataset.tileProgress),z:match?Number(match[1]):null}}),active=targets.find(item=>item.role==="active")??null;return{phase:document.querySelector("main")?.className??"",time:audio?.currentTime??0,paused:audio?.paused??true,activeId:active?.id??null,objectZ:active?.z??null,objects:targets.length,targets,effects:document.querySelectorAll(".hit-wave-pool.is-active,.dodge-wave-pair,.reward-effect.is-ring,.hit-flyoff,.feedback").length,at:performance.now()}})()`);
const sharedTargetDeltas=(before,after)=>before.targets.flatMap(item=>{const next=after.targets.find(candidate=>candidate.id===item.id);return next?[{id:item.id,fromRole:item.role,toRole:next.role,progress:next.progress-item.progress,z:item.z===null||next.z===null?null:next.z-item.z}]:[]});

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Page.bringToFront");
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
  for(const text of ["노래 고르기","FLICK STRIKE","게임 시작"]){assert.equal(await clickText(text),true);await delay(80)}
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")&&(document.querySelector("audio")?.currentTime??0)>2&&!!document.querySelector(".game-cube[aria-label],.dodge-wall[aria-label],.ring-tunnel")`,"active play");
  const cycles=[];

  for(let cycle=0;cycle<3;cycle++){
    const before=await snapshot();
    await evaluate(`(()=>{const audio=document.querySelector("audio");audio.pause();audio.dispatchEvent(new Event("waiting"))})()`);
    await delay(120);
    const stalledStart=await snapshot();
    await delay(780);
    const stalledEnd=await snapshot();
    assert.match(stalledEnd.phase,/phase-playing/,`cycle ${cycle+1} left gameplay while buffering`);
    assert.equal(stalledEnd.paused,true,`cycle ${cycle+1} media did not stay paused during buffering`);
    assert.ok(stalledEnd.time-stalledStart.time<.03,`cycle ${cycle+1} media advanced ${(stalledEnd.time-stalledStart.time).toFixed(3)}s while stalled`);
    const stalledDeltas=sharedTargetDeltas(stalledStart,stalledEnd);
    assert.ok(stalledDeltas.length>0,`cycle ${cycle+1} lost every queued target while stalled`);
    assert.ok(stalledDeltas.every(item=>Math.abs(item.progress)<.005),`cycle ${cycle+1} target timeline moved while stalled: ${JSON.stringify(stalledDeltas)}`);

    assert.equal(await evaluate(`document.querySelector("audio").play().then(()=>true).catch(()=>false)`),true,`cycle ${cycle+1} media could not resume`);
    await waitFor(`!document.querySelector("audio")?.paused`,`cycle ${cycle+1} playing resume`,80);
    await delay(90);
    const resumed=await snapshot();
    const resumedDeltas=sharedTargetDeltas(stalledEnd,resumed);
    assert.ok(resumedDeltas.length>0,`cycle ${cycle+1} replaced the complete target queue after buffering`);
    assert.ok(resumedDeltas.every(item=>item.progress>=-.005&&item.progress<.12),`cycle ${cycle+1} target timeline jumped after buffering: ${JSON.stringify(resumedDeltas)}`);
    if(resumed.activeId!==stalledEnd.activeId)assert.ok(stalledEnd.targets.some(item=>item.id===resumed.activeId&&item.role==="queued"),`cycle ${cycle+1} promoted unseen target ${resumed.activeId}`);
    await delay(500);
    const advanced=await snapshot();
    assert.ok(advanced.time-resumed.time>.35&&advanced.time-resumed.time<.75,`cycle ${cycle+1} media advanced ${(advanced.time-resumed.time).toFixed(3)}s after recovery`);
    if(resumed.objectZ!==null&&advanced.objectZ!==null)assert.notEqual(advanced.objectZ,resumed.objectZ,`cycle ${cycle+1} object did not resume`);
    cycles.push({before,stalledStart,stalledEnd,resumed,advanced});
  }

  await send("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape"});
  await send("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape"});
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"pause cleanup");
  assert.equal(await clickText("메인 메뉴"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"main cleanup");
  const cleanup=await evaluate(`({objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length,effects:document.querySelectorAll(".hit-wave-pool.is-active,.dodge-wave-pair,.reward-effect.is-ring,.hit-flyoff,.feedback").length,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime}))})`);
  assert.equal(cleanup.objects,0);
  assert.equal(cleanup.effects,0);
  assert.ok(cleanup.audio.every(item=>item.paused&&item.time===0));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({buffering:"three-freeze-resume-cycles",cycles,cleanup,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
