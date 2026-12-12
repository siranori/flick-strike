import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const target=await fetch(`${endpoint}/json/new?${encodeURIComponent("about:blank")}`,{method:"PUT"}).then(response=>response.json());
const socket=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{socket.once("open",resolve);socket.once("error",reject)});
let commandId=0;
const pending=new Map(),exceptions=[],networkFailures=[];
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++commandId;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}))});
socket.on("message",raw=>{
  const message=JSON.parse(raw.toString());
  if(message.id){const item=pending.get(message.id);if(!item)return;pending.delete(message.id);if(message.error)item.reject(new Error(message.error.message));else item.resolve(message.result)}
  else if(message.method==="Runtime.exceptionThrown")exceptions.push(message.params.exceptionDetails?.text??"Runtime exception");
  else if(message.method==="Network.loadingFailed")networkFailures.push({error:message.params.errorText,canceled:message.params.canceled??false});
});
const evaluate=expression=>send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true}).then(result=>result.result.value);
const waitFor=async(expression,label,attempts=1200)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`Timed out waiting for ${label}`)};
const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;button.click();return true})()`);
const keyByLabel={"↑ 타격":"ArrowUp","↗ 타격":"PageUp","→ 타격":"ArrowRight","↘ 타격":"PageDown","↓ 타격":"ArrowDown","↙ 타격":"End","← 타격":"ArrowLeft","↖ 타격":"Home"};
const press=async key=>{await send("Input.dispatchKeyEvent",{type:"keyDown",key,code:key});await send("Input.dispatchKeyEvent",{type:"keyUp",key,code:key})};
const clearLitTarget=async()=>{const label=await evaluate(`document.querySelector(".game-cube[aria-label].is-lit")?.getAttribute("aria-label")??""`),key=keyByLabel[label];if(key)await press(key)};
const snapshot=()=>evaluate(`(()=>{const audio=document.querySelector("audio"),object=document.querySelector("[data-tile-role=active]"),match=object?.style.transform.match(/translateZ\\((-?[\\d.]+)px\\)/),targets=[...document.querySelectorAll("[data-tile-id][data-tile-role]")].map(item=>({id:item.dataset.tileId,role:item.dataset.tileRole}));return{phase:document.querySelector("main")?.className??"",time:audio?.currentTime??0,readyState:audio?.readyState??0,networkState:audio?.networkState??0,objectZ:match?Number(match[1]):null,objects:targets.length,targets,flyoffs:document.querySelectorAll(".hit-flyoff").length,at:performance.now()}})()`);
const network=params=>send("Network.emulateNetworkConditions",params);

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Network.enable")]);
  await send("Network.clearBrowserCache");
  await send("Network.setCacheDisabled",{cacheDisabled:true});
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await network({offline:false,latency:120,downloadThroughput:80_000,uploadThroughput:30_000,connectionType:"cellular3g"});
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
  for(const text of ["노래 고르기","NEON COLLISION","게임 시작"]){assert.equal(await clickText(text),true);await delay(80)}
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")&&(document.querySelector("audio")?.currentTime??0)>2`,"active play");
  const before=await snapshot();

  await network({offline:true,latency:0,downloadThroughput:0,uploadThroughput:0,connectionType:"none"});
  const offlineStart=await snapshot(),offlineStartedAt=performance.now();
  while(performance.now()-offlineStartedAt<8000){await clearLitTarget();await delay(90)}
  const offlineEnd=await snapshot();
  assert.match(offlineEnd.phase,/phase-playing/);
  assert.ok(offlineEnd.time-offlineStart.time>6.5,`buffered music advanced only ${(offlineEnd.time-offlineStart.time).toFixed(3)}s while offline`);
  assert.ok(offlineEnd.time-offlineStart.time<9.5,`buffered music jumped ${(offlineEnd.time-offlineStart.time).toFixed(3)}s while offline`);
  assert.ok(offlineEnd.objects>0&&offlineEnd.objects<=3,`offline play held ${offlineEnd.objects} core objects`);
  assert.equal(offlineEnd.targets.filter(item=>item.role==="active").length,1,"offline play lost its single active target");
  assert.equal(new Set(offlineEnd.targets.map(item=>item.id)).size,offlineEnd.targets.length,"offline play duplicated a queued target");
  assert.ok(offlineEnd.flyoffs<=1,`offline play accumulated ${offlineEnd.flyoffs} hit flyoffs`);

  await network({offline:false,latency:80,downloadThroughput:200_000,uploadThroughput:90_000,connectionType:"cellular4g"});
  await waitFor(`(document.querySelector("audio")?.currentTime??0)>${offlineEnd.time+.3}`,"network recovery");
  const recovered=await snapshot();
  await delay(500);
  const advanced=await snapshot();
  assert.ok(advanced.time-recovered.time>.3,"music did not continue after network recovery");

  await send("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape"});
  await send("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape"});
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"pause cleanup");
  assert.equal(await clickText("메인 메뉴"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"main cleanup");
  const cleanup=await evaluate(`({objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime}))})`);
  assert.equal(cleanup.objects,0);assert.ok(cleanup.audio.every(item=>item.paused&&item.time===0));assert.deepEqual(exceptions,[]);
  console.log(JSON.stringify({networkRecovery:"buffered-offline-playback-aligned",before,offlineStart,offlineEnd,recovered,advanced,networkFailures,cleanup,exceptions}));
}finally{
  await network({offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1,connectionType:"none"}).catch(()=>{});
  await send("Network.setCacheDisabled",{cacheDisabled:false}).catch(()=>{});
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
