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
const waitFor=async(expression,label,attempts=300)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`Timed out waiting for ${label}`)};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Page.bringToFront");
  await send("Page.navigate",{url});
  await waitFor(`document.readyState==="complete"&&!!document.querySelector('meta[property="og:image"]')`,"public metadata");
  const metadata=await evaluate(`({title:document.title,ogImage:document.querySelector('meta[property="og:image"]')?.content??"",ogImageAlt:document.querySelector('meta[property="og:image:alt"]')?.content??"",twitterImageAlt:document.querySelector('meta[name="twitter:image:alt"]')?.content??"",ogVideo:document.querySelector('meta[property="og:video"]')?.content??""})`);
  assert.match(metadata.title,/FLICK\/STRIKE/);
  assert.match(metadata.ogImage,/\/og-strike\.png$/);
  assert.equal(metadata.ogImageAlt,"FLICK/STRIKE 네온 8방향 리듬게임");
  assert.equal(metadata.twitterImageAlt,metadata.ogImageAlt);

  const image=await evaluate(`new Promise(resolve=>{const image=new Image();image.onload=()=>resolve({width:image.naturalWidth,height:image.naturalHeight,complete:image.complete});image.onerror=()=>resolve(null);image.src="/og-strike.png"})`);
  assert.deepEqual(image,{width:1672,height:941,complete:true});

  await evaluate(`(()=>{const video=document.createElement("video");video.id="submission-demo-audit";video.preload="auto";video.playsInline=true;video.src="/flick-strike-demo.mp4";document.body.append(video);video.load()})()`);
  await waitFor(`(()=>{const video=document.querySelector("#submission-demo-audit");return video&&video.readyState>=3&&Number.isFinite(video.duration)})()`,"demo media readiness",600);
  const ready=await evaluate(`(()=>{const video=document.querySelector("#submission-demo-audit");return{width:video.videoWidth,height:video.videoHeight,duration:video.duration,readyState:video.readyState,networkState:video.networkState}})()`);
  assert.deepEqual({width:ready.width,height:ready.height},{width:854,height:480});
  assert.ok(ready.duration>=74&&ready.duration<=76,`unexpected demo duration ${ready.duration}`);
  assert.ok(ready.readyState>=3);

  assert.equal(await evaluate(`document.querySelector("#submission-demo-audit").play().then(()=>true).catch(()=>false)`),true,"public demo could not start");
  const startedAt=await evaluate(`document.querySelector("#submission-demo-audit").currentTime`);
  await delay(900);
  const playing=await evaluate(`(()=>{const video=document.querySelector("#submission-demo-audit");return{time:video.currentTime,paused:video.paused,ended:video.ended,readyState:video.readyState}})()`);
  assert.equal(playing.paused,false);
  assert.equal(playing.ended,false);
  assert.ok(playing.time-startedAt>.55,`demo advanced only ${(playing.time-startedAt).toFixed(3)}s`);
  assert.ok(playing.readyState>=3);
  await evaluate(`(()=>{const video=document.querySelector("#submission-demo-audit");video.pause();video.remove()})()`);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({submissionMedia:"ready-and-playable",metadata,image,video:ready,playing,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
