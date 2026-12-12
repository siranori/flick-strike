import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const tracks=[
  {title:"FLICK STRIKE",end:191.8},
  {title:"NEON COLLISION",end:114.7},
  {title:"MOONSTEP",end:115.23},
  {title:"CHASING THE SIGNAL",end:303.44},
];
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
const pressEscape=async()=>{const base={key:"Escape",code:"Escape",windowsVirtualKeyCode:27,nativeVirtualKeyCode:27};await send("Input.dispatchKeyEvent",{type:"keyDown",...base});await send("Input.dispatchKeyEvent",{type:"keyUp",...base})};

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
  await send("Page.bringToFront");
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await send("Page.navigate",{url});
  await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
  const results=[];

  for(const track of tracks){
    assert.equal(await clickText("노래 고르기"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-songs")`,`song menu for ${track.title}`);
    assert.equal(await clickText(track.title),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,`difficulty for ${track.title}`);
    assert.equal(await clickText("게임 시작"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")&&(document.querySelector("audio")?.currentTime??0)>1&&document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length>0`,`active ${track.title}`);

    await pressEscape();
    await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,`paused seek for ${track.title}`);
    const seek=await evaluate(`(()=>{const audio=document.querySelector("audio");if(!audio)return null;const requested=${track.end+.03},target=Math.min(requested,Number.isFinite(audio.duration)?audio.duration-.01:requested);audio.currentTime=target;return{target,duration:audio.duration}})()`);
    assert.ok(seek&&seek.target>=track.end,`${track.title} could not seek to its authored ending`);
    await waitFor(`(()=>{const audio=document.querySelector("audio");return!!audio&&!audio.seeking&&audio.currentTime>${track.end-.2}})()`,`seeked ending for ${track.title}`);
    assert.equal(await clickText("계속하기"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-gameover")`,`result for ${track.title}`);
    await waitFor(`document.querySelector(".result-card")?.textContent.includes("TRACK CLEAR")`,`clear result for ${track.title}`);
    const atResult=await evaluate(`(()=>{const audio=document.querySelector("audio");return{paused:audio?.paused,time:audio?.currentTime??0,objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length,effects:document.querySelectorAll(".hit-wave-pool.is-active,.dodge-wave-pair,.reward-effect.is-ring,.hit-flyoff,.feedback").length,focus:document.activeElement?.textContent?.trim()??""}})()`);
    await delay(650);
    const settled=await evaluate(`({objects:document.querySelectorAll(".game-cube,.dodge-wall,.ring-tunnel").length,effects:document.querySelectorAll(".hit-wave-pool.is-active,.dodge-wave-pair,.reward-effect.is-ring,.hit-flyoff,.feedback").length,time:document.querySelector("audio")?.currentTime??0})`);
    assert.equal(atResult.paused,true,`${track.title} music did not stop at its authored ending`);
    assert.equal(atResult.objects,0,`${track.title} left an object on its result frame`);
    assert.equal(atResult.effects,0,`${track.title} left a transient effect on its result frame`);
    assert.match(atResult.focus,/다시 시작/,`${track.title} result did not focus restart`);
    assert.deepEqual(settled,{objects:0,effects:0,time:atResult.time},`${track.title} spawned or advanced after TRACK CLEAR`);
    results.push({title:track.title,seek,resultTime:Number(atResult.time.toFixed(3)),paused:atResult.paused,objects:settled.objects,effects:settled.effects,focus:atResult.focus});
    assert.equal(await clickText("메인 메뉴"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-intro")`,`menu cleanup for ${track.title}`);
  }

  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({trackEnd:"all-authored-endings-stop",results,errors}));
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
