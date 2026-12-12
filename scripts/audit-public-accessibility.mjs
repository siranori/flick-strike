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
const pressEscape=async()=>{const event={key:"Escape",code:"Escape",windowsVirtualKeyCode:27,nativeVirtualKeyCode:27};await send("Input.dispatchKeyEvent",{type:"keyDown",...event});await send("Input.dispatchKeyEvent",{type:"keyUp",...event})};
const tree=async()=>{const {nodes}=await send("Accessibility.getFullAXTree");return nodes.filter(node=>!node.ignored).map(node=>({role:node.role?.value??"",name:node.name?.value??"",value:node.value?.value??null}))};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable"),send("Accessibility.enable")]);
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
  const introTree=await tree(),introButtons=introTree.filter(node=>node.role==="button");
  assert.ok(introButtons.every(node=>node.name.trim()),"an intro button has no accessible name");
  assert.deepEqual(introButtons.map(node=>node.name),["노래 고르기","체험 튜토리얼"]);
  const introTargets=await evaluate(`[...document.querySelectorAll("button")].map(item=>{const rect=item.getBoundingClientRect();return{name:item.textContent.trim(),width:rect.width,height:rect.height}})`);
  assert.ok(introTargets.every(item=>item.width>=44&&item.height>=44),`an intro target is smaller than 44px: ${JSON.stringify(introTargets)}`);

  assert.equal(await clickText("노래 고르기"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-songs")`,"song menu");
  assert.equal(await clickText("FLICK STRIKE"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"difficulty menu");
  assert.equal(await clickText("게임 시작"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"game play");
  await waitFor(`!!document.querySelector(".game-cube[aria-label],.dodge-wall[aria-label]")`,"accessible target");
  const targetName=await evaluate(`document.querySelector(".game-cube[aria-label],.dodge-wall[aria-label]")?.getAttribute("aria-label")`);
  let gameTree=[],iconNodes=[];
  for(let attempt=0;attempt<60;attempt++){gameTree=await tree();iconNodes=gameTree.filter(node=>node.name===targetName.slice(0,1));if(gameTree.filter(node=>node.name===targetName).length===1&&!iconNodes.length)break;await delay(50)}
  assert.equal(gameTree.filter(node=>node.name===targetName).length,1,"the active target is not exposed exactly once");
  assert.equal(iconNodes.length,0,`a decorative direction icon is exposed separately: ${JSON.stringify(iconNodes)}`);
  const hpNode=gameTree.find(node=>node.role==="progressbar");
  assert.ok(hpNode,"the visual life gauge has no accessible value");
  assert.equal(hpNode.name,"HP");
  assert.equal(hpNode.value,70);
  const remainingTime=await evaluate(`document.querySelector("time.remaining-time")?.getAttribute("aria-label")`);
  assert.match(remainingTime,/^남은 시간 \d{2}:\d{2}$/);
  await pressEscape();
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"pause dialog");

  const pauseTree=await tree(),dialog=pauseTree.find(node=>node.role==="dialog"),pauseButtons=pauseTree.filter(node=>node.role==="button");
  assert.equal(dialog?.name,"일시정지");
  assert.deepEqual(pauseButtons.map(node=>node.name),["계속하기","처음부터 다시","메인 메뉴"]);
  const pauseTargets=await evaluate(`[...document.querySelectorAll(".result-card button")].map(item=>{const rect=item.getBoundingClientRect();return{name:item.textContent.trim(),width:rect.width,height:rect.height}})`);
  assert.ok(pauseTargets.every(item=>item.width>=44&&item.height>=44),`a pause target is smaller than 44px: ${JSON.stringify(pauseTargets)}`);
  assert.equal(await evaluate(`document.activeElement?.textContent?.trim()`),"계속하기");
  assert.equal(await clickText("메인 메뉴"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"main cleanup");
  const cleanup=await evaluate(`({objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime}))})`);
  assert.equal(cleanup.objects,0);
  assert.ok(cleanup.audio.every(item=>item.paused&&item.time===0));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({accessibility:"complete",introButtons:introButtons.map(node=>node.name),introTargets,targetName,hp:hpNode,remainingTime,dialog:dialog.name,pauseButtons:pauseButtons.map(node=>node.name),pauseTargets,focus:"계속하기",cleanup,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
