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

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Page.navigate",{url});
  for(let attempt=0;attempt<240;attempt++){if(await evaluate(`document.readyState==="complete"`).catch(()=>false))break;await delay(50)}
  const result=await send("Page.getAppManifest");
  const installability=await send("Page.getInstallabilityErrors");
  const manifest=JSON.parse(result.data);
  assert.equal(result.url,new URL("/manifest.webmanifest",url).href);
  assert.deepEqual(result.errors,[]);
  assert.equal(manifest.name,"FLICK/STRIKE — 8방향 리듬게임");
  assert.equal(manifest.display,"standalone");
  assert.equal(manifest.orientation,"portrait-primary");
  assert.equal(manifest.id,"/");
  assert.equal(manifest.scope,"/");
  assert.equal(manifest.lang,"ko");
  assert.deepEqual(manifest.categories,["games","music"]);
  assert.deepEqual(manifest.icons.map(icon=>icon.sizes),["192x192","512x512"]);
  const statusBar=await evaluate(`document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.content`);
  assert.equal(statusBar,"black");
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({manifest:"valid",display:manifest.display,orientation:manifest.orientation,id:manifest.id,scope:manifest.scope,lang:manifest.lang,categories:manifest.categories,statusBar,icons:manifest.icons.map(icon=>icon.sizes),installabilityErrors:installability.installabilityErrors,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
