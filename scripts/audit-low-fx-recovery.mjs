import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const target=await fetch(`${endpoint}/json/new?${encodeURIComponent(url)}`,{method:"PUT"}).then(response=>response.json());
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
const waitFor=async(expression,label,attempts=160)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return attempt*50;await delay(50)}throw new Error(`Timed out waiting for ${label}`)};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("체험 튜토리얼")&&!item.disabled)`,"tutorial button");
  assert.equal(await evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes("체험 튜토리얼"));button?.click();return!!button})()`),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial-intro")`,"tutorial overview");
  assert.equal(await evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes("연습 시작"));button?.click();return!!button})()`),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial")&&!!document.querySelector(".game-cube")`,"tutorial play");
  await evaluate(`globalThis.__frameBlocker=true;requestAnimationFrame(function block(){if(!globalThis.__frameBlocker)return;const end=performance.now()+46;while(performance.now()<end){}requestAnimationFrame(block)})`);
  const degradeMs=await waitFor(`document.querySelector("main")?.classList.contains("is-low-fx")`,"low-FX entry");
  await evaluate(`globalThis.__frameBlocker=false`);
  const recoverMs=await waitFor(`!document.querySelector("main")?.classList.contains("is-low-fx")`,"low-FX recovery",220);
  assert.ok(degradeMs<3000,`low-FX entry took ${degradeMs}ms`);
  assert.ok(recoverMs>=2400&&recoverMs<6000,`low-FX recovery took ${recoverMs}ms`);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({degradeMs,recoverMs,errors}));
}finally{
  await evaluate(`globalThis.__frameBlocker=false`).catch(()=>{});
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
