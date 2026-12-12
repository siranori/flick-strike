import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const viewportWidth=Number(process.env.SENSOR_AUDIT_WIDTH??390);
const viewportHeight=Number(process.env.SENSOR_AUDIT_HEIGHT??844);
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
const sampleBall=()=>evaluate(`(()=>{const arena=document.querySelector(".arena")?.getBoundingClientRect(),ball=document.querySelector(".judge-ball")?.getBoundingClientRect();return arena&&ball?{x:ball.left+ball.width/2-arena.left-arena.width/2,y:ball.top+ball.height/2-arena.top-arena.height/2}:null})()`);
const arenaCenter=()=>evaluate(`(()=>{const rect=document.querySelector(".arena")?.getBoundingClientRect();return rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:null})()`);
const touchPoint=(x,y)=>({x,y,id:1,radiusX:2,radiusY:2,force:1});
const streamOrientation=async(beta,gamma,frames=7,interval=55)=>{for(let index=0;index<frames;index++){const jitter=index%2?.002:-.002;await send("DeviceOrientation.setDeviceOrientationOverride",{alpha:0,beta:beta+jitter,gamma:gamma-jitter});await delay(interval)}};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Page.bringToFront");
  await send("Emulation.setDeviceMetricsOverride",{width:viewportWidth,height:viewportHeight,deviceScaleFactor:3,mobile:true});
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
  assert.equal(await clickText("노래 고르기"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-songs")`,"song menu");
  assert.equal(await clickText("FLICK STRIKE"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"difficulty menu");
  assert.equal(await clickText("게임 시작"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"game play");
  await waitFor(`!!document.querySelector(".judge-ball")`,"judge ball");

  await streamOrientation(20,-10,9);
  const center=await sampleBall();
  assert.ok(center,"judge ball center was not found");
  const readings={center};
  for(const [name,beta,gamma] of [["up",8,-10],["right",20,2],["down",32,-10],["left",20,-22]]){
    await streamOrientation(beta,gamma);
    readings[name]=await sampleBall();
  }
  assert.ok(readings.up.y<center.y-28,`up displacement was ${readings.up.y-center.y}px`);
  assert.ok(readings.right.x>center.x+38,`right displacement was ${readings.right.x-center.x}px`);
  assert.ok(readings.down.y>center.y+28,`down displacement was ${readings.down.y-center.y}px`);
  assert.ok(readings.left.x<center.x-38,`left displacement was ${readings.left.x-center.x}px`);
  for(const [name,beta,gamma] of [["up-right",8,2],["down-right",32,2],["down-left",32,-22],["up-left",8,-22]]){
    await streamOrientation(beta,gamma,5,35);
    readings[name]=await sampleBall();
  }
  assert.ok(readings["up-right"].x>center.x+38&&readings["up-right"].y<center.y-28,`up-right did not reach its corner: ${JSON.stringify(readings["up-right"])}`);
  assert.ok(readings["down-right"].x>center.x+38&&readings["down-right"].y>center.y+28,`down-right did not reach its corner: ${JSON.stringify(readings["down-right"])}`);
  assert.ok(readings["down-left"].x<center.x-38&&readings["down-left"].y>center.y+28,`down-left did not reach its corner: ${JSON.stringify(readings["down-left"])}`);
  assert.ok(readings["up-left"].x<center.x-38&&readings["up-left"].y<center.y-28,`up-left did not reach its corner: ${JSON.stringify(readings["up-left"])}`);
  assert.ok(Math.abs((readings["up-right"].x-center.x)+(readings["up-left"].x-center.x))<6,"upper diagonal x movement was not symmetric");
  assert.ok(Math.abs((readings["down-right"].y-center.y)+(readings["up-right"].y-center.y))<6,"right diagonal y movement was not symmetric");

  await delay(900);
  const stale=await sampleBall();
  assert.ok(Math.abs(stale.x-center.x)<4&&Math.abs(stale.y-center.y)<4,`stale sensor did not recenter: ${JSON.stringify(stale)}`);
  const touchCenter=await arenaCenter();
  assert.ok(touchCenter,"arena center was unavailable for stale-sensor touch fallback");
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchPoint(touchCenter.x,touchCenter.y)]});
  await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[touchPoint(touchCenter.x+90,touchCenter.y)]});
  await waitFor(`(()=>{const arena=document.querySelector(".arena")?.getBoundingClientRect(),ball=document.querySelector(".judge-ball")?.getBoundingClientRect();return!!arena&&!!ball&&ball.left+ball.width/2-arena.left-arena.width/2>35})()`,"touch fallback after stale sensor");
  const staleTouch=await sampleBall();
  await send("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});
  await waitFor(`(()=>{const arena=document.querySelector(".arena")?.getBoundingClientRect(),ball=document.querySelector(".judge-ball")?.getBoundingClientRect();if(!arena||!ball)return false;const x=ball.left+ball.width/2-arena.left-arena.width/2,y=ball.top+ball.height/2-arena.top-arena.height/2;return Math.abs(x)<4&&Math.abs(y+10)<4})()`,"recenter after stale-sensor touch fallback");
  await streamOrientation(22,-8,2);
  await streamOrientation(10,-8,7);
  const resumed=await sampleBall();
  assert.ok(resumed.y<center.y-28,`sensor did not resume after a stale stream: ${resumed.y-center.y}px`);
  assert.ok(await evaluate(`document.querySelector("main")?.classList.contains("phase-playing")`),"the sensor audit unexpectedly ended the run");
  await send("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape"});
  await send("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape"});
  await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"pause cleanup");
  assert.equal(await clickText("메인 메뉴"),true);
  await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,"main cleanup");
  const cleanup=await evaluate(`({objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length,audio:[...document.querySelectorAll("audio")].map(item=>({paused:item.paused,time:item.currentTime}))})`);
  assert.equal(cleanup.objects,0);
  assert.ok(cleanup.audio.every(item=>item.paused&&item.time===0));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({sensor:"mapped-touch-fallback-and-recovered",viewport:`${viewportWidth}×${viewportHeight}`,readings,stale,staleTouch,resumed,cleanup,errors}));
}finally{
  await send("DeviceOrientation.clearDeviceOrientationOverride").catch(()=>{});
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
