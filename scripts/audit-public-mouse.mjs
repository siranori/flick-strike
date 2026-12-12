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
const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;button.click();return true})()`);
const arenaCenter=()=>evaluate(`(()=>{const rect=document.querySelector(".arena")?.getBoundingClientRect();return rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:null})()`);
const moveMouse=async(dx,dy)=>{const center=await arenaCenter();assert.ok(center,"arena center was not found");await send("Input.dispatchMouseEvent",{type:"mouseMoved",x:center.x+dx,y:center.y+dy,button:"none",buttons:0,pointerType:"mouse"})};
const moveUntil=async(dx,dy,expression,label,attempts=160)=>{for(let attempt=0;attempt<attempts;attempt++){await moveMouse(dx,dy);if(await evaluate(expression).catch(()=>false))return;await delay(55)}throw new Error(`Timed out moving the mouse while waiting for ${label}`)};
const fastMoveUntil=async(dx,dy,expression,label,attempts=160)=>{for(let attempt=0;attempt<attempts;attempt++){await moveMouse(-dx*.8,-dy*.8);await delay(20);await moveMouse(dx,dy);await delay(20);if(await evaluate(expression).catch(()=>false))return}const diagnostics=await evaluate(`({phase:document.querySelector("main")?.className??"",target:document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")??"",feedback:document.querySelector(".feedback")?.textContent??"",guide:document.querySelector(".tutorial-visual-guide")?.className??""})`).catch(()=>null);throw new Error(`Timed out moving the mouse quickly while waiting for ${label}: ${JSON.stringify(diagnostics)}`)};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Emulation.setDeviceMetricsOverride",{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("체험 튜토리얼")&&!item.disabled)`,"tutorial button");
  assert.equal(await clickText("체험 튜토리얼"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial-intro")`,"tutorial overview");
  assert.equal(await clickText("연습 시작"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-tutorial")`,"tutorial practice");
  assert.equal(await evaluate(`document.querySelector(".tutorial-live-panel")===null`),true,"retired tutorial header returned");
  await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")==="→ 타격"`,"mouse hit window");
  const before=await evaluate(`(()=>{const rect=document.querySelector(".judge-ball")?.getBoundingClientRect();return rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:null})()`);
  await moveUntil(82,0,`document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")==="← 타격"`,"left hit tutorial",80);
  const moved=await evaluate(`(()=>{const rect=document.querySelector(".judge-ball")?.getBoundingClientRect();return rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:null})()`);
  assert.ok(before&&moved&&moved.x>before.x+35,`the ball did not follow the mouse: ${JSON.stringify({before,moved})}`);
  await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")==="← 타격"`,"left hit window");
  await moveUntil(-82,0,`document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")==="↑ 타격"`,"up hit tutorial",80);
  await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")==="↑ 타격"`,"up hit window");
  await moveUntil(0,-82,`document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label")==="↓ 타격"`,"down hit tutorial",80);
  await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")==="↓ 타격"`,"down hit window");
  await moveUntil(0,82,`document.querySelector(".tutorial-visual-guide")?.classList.contains("is-strong")`,"strong hit tutorial",80);
  await waitFor(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")==="→ 타격"`,"strong hit window");
  await fastMoveUntil(110,0,`document.querySelector(".tutorial-visual-guide")?.classList.contains("guide-ring")`,"ring tutorial",240);
  await waitFor(`document.querySelector(".ring-tunnel")?.getAttribute("aria-label")==="링 통과"`,"accessible ring tunnel");
  await moveUntil(0,-68,`document.querySelector(".tutorial-visual-guide")?.classList.contains("guide-wall")`,"wall tutorial",120);
  await moveUntil(104,0,`document.querySelector(".tutorial-complete")?.textContent.includes("실전")`,"tutorial completion");
  await delay(800);
  const state=await evaluate(`({complete:!!document.querySelector(".tutorial-complete"),transients:document.querySelectorAll(".hit-wave-pool.is-active,.dodge-wave-pair,.reward-effect.is-ring,.hit-flyoff").length,scrollX:document.documentElement.scrollWidth-innerWidth,scrollY:document.documentElement.scrollHeight-innerHeight})`);
  assert.equal(state.complete,true);
  assert.equal(await evaluate(`document.activeElement?.textContent?.trim()`),"노래 고르기");
  assert.equal(state.transients,0);
  assert.ok(state.scrollX<=1&&state.scrollY<=1,`mouse play scrolled the page ${state.scrollX}×${state.scrollY}`);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({mouseTutorial:"complete",ballDelta:{x:Math.round(moved.x-before.x),y:Math.round(moved.y-before.y)},...state,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
