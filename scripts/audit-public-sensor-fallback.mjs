import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const viewportWidth=Number(process.env.FALLBACK_AUDIT_WIDTH??390);
const viewportHeight=Number(process.env.FALLBACK_AUDIT_HEIGHT??844);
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
const touchPoint=(x,y)=>({x,y,id:1,radiusX:2,radiusY:2,force:1});

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Emulation.setDeviceMetricsOverride",{width:viewportWidth,height:viewportHeight,deviceScaleFactor:3,mobile:true});
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`(()=>{if(!globalThis.DeviceOrientationEvent)return;Object.defineProperty(globalThis.DeviceOrientationEvent,"requestPermission",{configurable:true,value:async()=>"denied"})})()`});
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
  assert.equal(await clickText("노래 고르기"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-songs")`,"song menu");
  assert.equal(await clickText("FLICK STRIKE"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"difficulty menu");
  assert.equal(await clickText("쉬움"),true);
  assert.equal(await clickText("게임 시작"),true);
  await waitFor(`document.querySelector(".countdown span")?.textContent.includes("센서 없음")`,"sensor fallback countdown");
  const fallbackText=await evaluate(`document.querySelector(".countdown span")?.textContent??""`);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"fallback play");
  await waitFor(`!!document.querySelector(".game-cube.is-lit[aria-label]")`,"fallback hit window");
  const targetState=await evaluate(`(()=>{const arena=document.querySelector(".arena")?.getBoundingClientRect(),label=document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")??"";return arena?{x:arena.left+arena.width/2,y:arena.top+arena.height/2,label}:null})()`);
  assert.ok(targetState,"fallback target was not found");
  const direction={"↑ 타격":[0,-96],"↗ 타격":[88,-88],"→ 타격":[96,0],"↘ 타격":[88,88],"↓ 타격":[0,96],"↙ 타격":[-88,88],"← 타격":[-96,0],"↖ 타격":[-88,-88]}[targetState.label];
  assert.ok(direction,`unknown fallback target ${targetState.label}`);
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(targetState.x,targetState.y)]});
  try{
    for(let attempt=0;attempt<120;attempt++){
      const pulse=attempt%2===0?1:.72;
      await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[touchPoint(targetState.x+direction[0]*pulse,targetState.y+direction[1]*pulse)]});
      if(await evaluate(`Number(document.querySelector(".hud > div:first-child strong")?.textContent??0)>0`))break;
      await delay(34);
    }
  }finally{
    await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  }
  const hit=await evaluate(`({score:Number(document.querySelector(".hud > div:first-child strong")?.textContent??0),feedback:document.querySelector(".feedback")?.textContent??""})`);
  assert.ok(hit.score>0,`fallback swipe did not score: ${JSON.stringify(hit)}`);
  await send("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
  await send("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape",windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"fallback pause");
  assert.equal(await clickText("메인 메뉴"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"fallback cleanup");
  const cleanup=await evaluate(`({objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime}))})`);
  assert.equal(cleanup.objects,0);
  assert.ok(cleanup.audio.every(item=>item.paused&&item.time===0));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({sensorFallback:"swipe-complete",viewport:`${viewportWidth}×${viewportHeight}`,fallbackText,target:targetState.label,hit,cleanup,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
