import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const viewports=[[320,568],[390,844],[402,874],[844,390],[874,402],[1280,720]];
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function auditViewport(width,height){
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
  const waitFor=async(expression,label,attempts=180)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`${width}×${height} timed out waiting for ${label}`)};
  const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;button.click();return true})()`);
  const layout=selector=>evaluate(`(()=>{const root=document.documentElement,panel=document.querySelector(${JSON.stringify(selector)}),rect=panel?.getBoundingClientRect(),buttons=panel?[...panel.querySelectorAll("button")].map(button=>{const box=button.getBoundingClientRect();return{text:button.textContent.trim(),left:box.left,top:box.top,right:box.right,bottom:box.bottom,width:box.width,height:box.height}}):[];return{scrollX:root.scrollWidth-innerWidth,scrollY:root.scrollHeight-innerHeight,panel:rect?{left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom}:null,buttons}})()`);
  const inside=(item,tolerance=1)=>item.left>=-tolerance&&item.top>=-tolerance&&item.right<=width+tolerance&&item.bottom<=height+tolerance&&item.width>=44&&item.height>=28;
  try{
    await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
    await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:width<1000?3:1,mobile:width<1000});
    if(width<1000)await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
    await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
    const main=await layout(".menu-card");
    assert.ok(main.buttons.every(button=>inside(button)),`${width}×${height} main button escaped viewport`);
    assert.equal(await clickText("노래 고르기"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-songs")`,"song menu");
    let touchScroll=null;
    if(width===320&&height===568){
      const before=await evaluate(`(()=>{const card=document.querySelector(".song-card"),rect=card?.getBoundingClientRect();return card&&rect?{top:card.scrollTop,x:rect.left+rect.width/2,y:Math.min(innerHeight-24,rect.bottom-30),max:card.scrollHeight-card.clientHeight}:null})()`);
      assert.ok(before&&before.max>40,"small song menu did not need an inner scroll");
      await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:before.x,y:before.y,id:1,radiusX:2,radiusY:2,force:1}]});
      await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:before.x,y:before.y-190,id:1,radiusX:2,radiusY:2,force:1}]});
      await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      await delay(300);
      const after=await evaluate(`document.querySelector(".song-card")?.scrollTop??0`);
      assert.ok(after>20,`small song menu ignored touch scrolling: ${after}px`);
      touchScroll=Math.round(after);
    }
    await evaluate(`(()=>{const list=document.querySelector(".song-list");if(list)list.scrollTop=list.scrollHeight;const card=document.querySelector(".song-card");if(card)card.scrollTop=card.scrollHeight})()`);
    const songs=await layout(".song-card");
    const lastSong=songs.buttons.find(button=>button.text.includes("CHASING THE SIGNAL"));
    assert.ok(lastSong&&inside(lastSong),`${width}×${height} last song is not reachable`);
    assert.equal(await clickText("CHASING THE SIGNAL"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-difficulty")`,"difficulty menu");
    await evaluate(`(()=>{const card=document.querySelector(".start-card");if(card)card.scrollTop=card.scrollHeight})()`);
    const difficulty=await layout(".start-card");
    for(const text of ["게임 시작","곡 다시 고르기"]){const button=difficulty.buttons.find(item=>item.text.includes(text));assert.ok(button&&inside(button),`${width}×${height} ${text} is not reachable`)}
    assert.equal(await clickText("게임 시작"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"game play");
    await waitFor(`!!document.querySelector(".judge-ball")&&!!document.querySelector(".hp-display")`,"gameplay HUD");
    const gameplay=await evaluate(`(()=>{const box=selector=>{const rect=document.querySelector(selector)?.getBoundingClientRect();return rect?{left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom,width:rect.width,height:rect.height}:null};return{hud:box(".hud"),score:box(".hud > div:first-child"),brand:box(".brand"),combo:box(".hud-right"),arena:box(".arena"),hp:box(".hp-display"),ball:box(".judge-ball"),scrollX:document.documentElement.scrollWidth-innerWidth,scrollY:document.documentElement.scrollHeight-innerHeight}})()`);
    for(const [name,rect] of Object.entries(gameplay).filter(([name])=>!["scrollX","scrollY"].includes(name))){
      assert.ok(rect&&rect.left>=-1&&rect.top>=-1&&rect.right<=width+1&&rect.bottom<=height+1,`${width}×${height} ${name} escaped viewport: ${JSON.stringify(rect)}`);
    }
    assert.ok(gameplay.hud.bottom<=gameplay.arena.top+1,`${width}×${height} HUD overlapped the arena`);
    assert.ok(gameplay.score.right<=gameplay.brand.left+1&&gameplay.brand.right<=gameplay.combo.left+1,`${width}×${height} HUD columns overlapped`);
    assert.ok(gameplay.hp.top>=gameplay.arena.top&&gameplay.hp.bottom<=gameplay.arena.bottom+1,`${width}×${height} HP escaped the arena`);
    assert.ok(gameplay.scrollX<=1&&gameplay.scrollY<=1,`${width}×${height} gameplay overflowed ${gameplay.scrollX}×${gameplay.scrollY}`);
    await send("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape"});
    await send("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape"});
    await waitFor(`document.querySelector("main")?.classList.contains("phase-paused")`,"pause menu");
    const pause=await layout(".pause-card");
    assert.ok(pause.buttons.every(button=>inside(button)),`${width}×${height} pause button escaped viewport`);
    for(const state of [main,songs,difficulty,pause])assert.ok(state.scrollX<=1&&state.scrollY<=1,`${width}×${height} page overflowed ${state.scrollX}×${state.scrollY}`);
    assert.deepEqual(errors,[]);
    return{viewport:`${width}×${height}`,mainButtons:main.buttons.length,lastSongBottom:Math.round(lastSong.bottom),touchScroll,pauseButtons:pause.buttons.length,hudHeight:Math.round(gameplay.hud.height),hpBottom:Math.round(gameplay.hp.bottom),overflow:[pause.scrollX,pause.scrollY],errors};
  }finally{
    socket.close();
    await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
  }
}

const results=[];
for(const viewport of viewports)results.push(await auditViewport(...viewport));
console.log(JSON.stringify(results));
