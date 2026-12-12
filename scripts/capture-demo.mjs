import { mkdir, rm, writeFile } from "node:fs/promises";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const gameUrl=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const output=process.argv[3]??"/tmp/flick-strike-demo-frames";
const fps=15;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});

const target=await fetch(`${endpoint}/json/new?${encodeURIComponent(gameUrl)}`,{method:"PUT"}).then(response=>response.json());
const socket=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{socket.once("open",resolve);socket.once("error",reject)});

let commandId=0;
const pending=new Map();
let latestFrame=null;
const send=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++commandId;
  pending.set(id,{resolve,reject});
  socket.send(JSON.stringify({id,method,params}));
});
socket.on("message",raw=>{
  const message=JSON.parse(raw.toString());
  if(message.method==="Page.screencastFrame"){
    latestFrame=Buffer.from(message.params.data,"base64");
    void send("Page.screencastFrameAck",{sessionId:message.params.sessionId}).catch(()=>{});
    return;
  }
  if(message.id){
    const item=pending.get(message.id);
    if(!item)return;
    pending.delete(message.id);
    if(message.error)item.reject(new Error(message.error.message));else item.resolve(message.result);
    return;
  }
});

const evaluate=expression=>send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true}).then(result=>result.result.value);
const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button)return false;button.click();return true})()`);
const press=key=>send("Input.dispatchKeyEvent",{type:"keyDown",key,code:key}).then(()=>send("Input.dispatchKeyEvent",{type:"keyUp",key,code:key}));
const moveBall=async(x,y)=>{
  const center=await evaluate(`(()=>{const rect=document.querySelector(".arena")?.getBoundingClientRect();return rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:null})()`);
  if(center)await send("Input.dispatchMouseEvent",{type:"mouseMoved",x:center.x+x,y:center.y+y,button:"none",buttons:0,pointerType:"mouse"});
};

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride",{width:1280,height:720,deviceScaleFactor:1,mobile:false});
await send("Page.bringToFront");
for(let attempt=0;attempt<150;attempt++){
  if(await evaluate(`!![...document.querySelectorAll('button')].find(button=>button.textContent.includes('노래 고르기')&&!button.disabled)`).catch(()=>false))break;
  await delay(100);
  if(attempt===149)throw new Error("Game menu did not become interactive");
}
if(process.env.DEMO_PROBE){
  console.log(JSON.stringify(await evaluate(`({title:document.title,ready:document.readyState,buttons:[...document.querySelectorAll('button')].map(button=>({text:button.textContent,disabled:button.disabled}))})`)));
  socket.close();
  process.exit(0);
}
let recording=true,lastFrame=-1;
let uniqueFrames=0,lastWrittenFrame=null;
let qualityWindow=false,gameplayRun=0,maxGameplayIdenticalRun=0,gameplayLastFrame=null;
await send("Page.startScreencast",{format:"jpeg",quality:86,maxWidth:1280,maxHeight:720,everyNthFrame:1});
for(let attempt=0;attempt<100&&!latestFrame;attempt++)await delay(20);
if(!latestFrame)throw new Error("Chrome screencast did not provide a first frame");
const recordingStarted=performance.now();
const captureLoop=(async()=>{
  while(recording){
    const targetFrame=Math.floor((performance.now()-recordingStarted)/1000*fps);
    if(targetFrame>lastFrame){
      const data=latestFrame;
      if(!lastWrittenFrame||!data.equals(lastWrittenFrame))uniqueFrames++;
      lastWrittenFrame=data;
      for(let index=lastFrame+1;index<=targetFrame;index++){
        if(qualityWindow){gameplayRun=gameplayLastFrame&&data.equals(gameplayLastFrame)?gameplayRun+1:1;maxGameplayIdenticalRun=Math.max(maxGameplayIdenticalRun,gameplayRun);gameplayLastFrame=data}
        await writeFile(`${output}/frame-${String(index).padStart(5,"0")}.jpg`,data);
      }
      lastFrame=targetFrame;
    }
    const nextAt=recordingStarted+(lastFrame+1)*1000/fps;
    await delay(Math.max(0,nextAt-performance.now()));
  }
})();
await delay(2200);
console.log("song menu",await clickText("노래 고르기"));
await delay(2200);
console.log("track",await clickText("FLICK STRIKE"));
await delay(2200);
console.log("start",await clickText("게임 시작"));
const qualityWindowTimer=setTimeout(()=>{qualityWindow=true},3000);

const keyByLabel={"↑ 타격":"ArrowUp","↗ 타격":"PageUp","→ 타격":"ArrowRight","↘ 타격":"PageDown","↓ 타격":"ArrowDown","↙ 타격":"End","← 타격":"ArrowLeft","↖ 타격":"Home"};
const wallSafeOffset={"위 벽":[0,105],"오른쪽 벽":[-110,0],"아래 벽":[0,-105],"왼쪽 벽":[110,0]};
const events=[];
const badFeedback=[];
let lastTarget="",lastRingPasses=0,gameoverAt=null,wallSounded=false,lastFeedback="";
const autoplay=setInterval(async()=>{
  const state=await evaluate(`(()=>{const item=document.querySelector('.game-cube[aria-label].is-lit,.dodge-wall[aria-label]'),rings=document.querySelectorAll('.tunnel-ring.is-passed').length,shell=document.querySelector('.game-shell');return{label:item?.getAttribute('aria-label')||'',danger:item?.classList.contains('is-danger')||false,feedback:document.querySelector('.feedback')?.textContent||'',rings,gameover:shell?.classList.contains('phase-gameover')||false}})()`).catch(()=>({label:"",danger:false,feedback:"",rings:0,gameover:false}));
  const at=(performance.now()-recordingStarted)/1000;
  if(state.feedback!==lastFeedback&&["MISS","WRONG WAY","TOO EARLY"].includes(state.feedback))badFeedback.push({text:state.feedback,at});
  lastFeedback=state.feedback;
  if(state.gameover&&gameoverAt===null){gameoverAt=at;qualityWindow=false}
  if(state.rings<lastRingPasses)lastRingPasses=0;
  while(lastRingPasses<state.rings){lastRingPasses++;events.push({kind:"ring",at})}
  const targetLabel=state.label;
  if(!targetLabel){if(lastTarget.endsWith("벽"))await moveBall(0,0).catch(()=>{});lastTarget="";wallSounded=false;return}
  if(targetLabel.endsWith("벽")){
    if(targetLabel!==lastTarget){lastTarget=targetLabel;wallSounded=false;const [x,y]=wallSafeOffset[targetLabel]??[0,0];await moveBall(x,y).catch(()=>{})}
    if(state.danger&&!wallSounded){wallSounded=true;events.push({kind:"dodge",at})}
    return;
  }
  if(lastTarget.endsWith("벽")){await moveBall(0,0).catch(()=>{});wallSounded=false}
  if(targetLabel===lastTarget)return;
  lastTarget=targetLabel;
  const key=keyByLabel[targetLabel];
  if(key){events.push({kind:"hit",at});await press(key).catch(()=>{})}
},24);

for(let elapsed=0;elapsed<48_000&&gameoverAt===null;elapsed+=100)await delay(100);
if(gameoverAt===null){
  qualityWindow=false;
  await press("Escape");
  gameoverAt=(performance.now()-recordingStarted)/1000;
}
await delay(4_000);
clearInterval(autoplay);
clearTimeout(qualityWindowTimer);
recording=false;
await captureLoop;
await send("Page.stopScreencast").catch(()=>{});
if(maxGameplayIdenticalRun>Math.ceil(fps*.8)){socket.close();throw new Error(`Demo capture froze for ${(maxGameplayIdenticalRun/fps).toFixed(2)}s during gameplay`)}
if(badFeedback.length){socket.close();throw new Error(`Demo capture contains failed judgments: ${JSON.stringify(badFeedback)}`)}
for(const kind of ["hit","ring","dodge"])if(!events.some(event=>event.kind===kind)){socket.close();throw new Error(`Demo capture is missing a ${kind} event`)}
await writeFile(`${output}/events.json`,JSON.stringify({events,badFeedback,musicStartAt:6.6,musicStopAt:gameoverAt,durationSeconds:(lastFrame+1)/fps},null,2));
socket.close();
console.log(JSON.stringify({output,frames:lastFrame+1,uniqueFrames,maxGameplayIdenticalRun,maxGameplayFreezeSeconds:maxGameplayIdenticalRun/fps,fps,events:events.length,badFeedback:badFeedback.length,musicStartAt:6.6,musicStopAt:gameoverAt,durationSeconds:(lastFrame+1)/fps}));
