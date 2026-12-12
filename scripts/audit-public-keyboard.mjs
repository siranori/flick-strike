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
const KEY_META={Tab:[9,"Tab"],Enter:[13,"Enter"],Escape:[27,"Escape"],ArrowUp:[38,"ArrowUp"],ArrowDown:[40,"ArrowDown"],ArrowLeft:[37,"ArrowLeft"],ArrowRight:[39,"ArrowRight"],q:[81,"KeyQ"],e:[69,"KeyE"],z:[90,"KeyZ"],c:[67,"KeyC"]};
const press=async(key)=>{const [keyCode,code]=KEY_META[key]??[0,key],base={key,code,windowsVirtualKeyCode:keyCode,nativeVirtualKeyCode:keyCode};await send("Input.dispatchKeyEvent",{type:"keyDown",...base,...(key==="Enter"?{text:"\r",unmodifiedText:"\r"}:{})});await send("Input.dispatchKeyEvent",{type:"keyUp",...base})};
const focus=()=>evaluate(`(()=>{const item=document.activeElement,style=item?getComputedStyle(item):null;return{text:item?.textContent?.trim()??"",tag:item?.tagName??"",outline:style?style.outlineStyle+" "+style.outlineWidth:""}})()`);

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Emulation.setDeviceMetricsOverride",{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await send("Page.bringToFront");
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");

  await press("Tab");
  const mainFocus=await focus();
  assert.match(mainFocus.text,/노래 고르기/);
  assert.equal(mainFocus.tag,"BUTTON");
  assert.equal(mainFocus.outline,"solid 2px");
  await press("Enter");
  await waitFor(`document.querySelector("main")?.classList.contains("phase-songs")`,"song menu");

  await press("Tab");
  const songFocus=await focus();
  assert.match(songFocus.text,/FLICK STRIKE/);
  await press("Enter");
  await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"difficulty menu");

  for(let index=0;index<5;index++)await press("Tab");
  const startFocus=await focus();
  assert.match(startFocus.text,/게임 시작/);
  await press("Enter");
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"game play");

  await press("Escape");
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"pause menu");
  const continueFocus=await focus();
  assert.match(continueFocus.text,/계속하기/);
  await press("Enter");
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"resumed play");

  await waitFor(`!!document.querySelector(".game-cube.is-lit[aria-label]")`,"keyboard hit window");
  const targetLabel=await evaluate(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")`);
  const targetKey={"↑ 타격":"ArrowUp","↓ 타격":"ArrowDown","← 타격":"ArrowLeft","→ 타격":"ArrowRight","↖ 타격":"q","↗ 타격":"e","↙ 타격":"z","↘ 타격":"c"}[targetLabel];
  assert.ok(targetKey,`unknown keyboard target ${targetLabel}`);
  await press(targetKey);
  await waitFor(`Number(document.querySelector(".hud strong")?.textContent)>0`,"keyboard score");
  const keyboardHit=await evaluate(`({score:Number(document.querySelector(".hud strong")?.textContent),feedback:document.querySelector(".feedback")?.textContent??""})`);
  assert.ok(keyboardHit.score>0);
  assert.match(keyboardHit.feedback,/PERFECT|GREAT|GOOD/);

  await press("Escape");
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"second pause menu");
  for(let index=0;index<2;index++)await press("Tab");
  const menuFocus=await focus();
  assert.match(menuFocus.text,/메인 메뉴/);
  await press("Enter");
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"returned main menu");
  const cleanup=await evaluate(`({objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime}))})`);
  assert.equal(cleanup.objects,0);
  assert.ok(cleanup.audio.every(item=>item.paused&&item.time===0));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({keyboard:"complete",mainFocus,songFocus,startFocus,continueFocus,keyboardHit:{targetLabel,targetKey,...keyboardHit},menuFocus,cleanup,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
