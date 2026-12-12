import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const tracks=["FLICK STRIKE","NEON COLLISION","MOONSTEP","CHASING THE SIGNAL"];
const keyForArrow={"↑":"ArrowUp","↗":"PageUp","→":"ArrowRight","↘":"PageDown","↓":"ArrowDown","↙":"End","←":"ArrowLeft","↖":"Home"};
const offsetForArrow={"↑":[0,-100],"↗":[78,-78],"→":[100,0],"↘":[78,78],"↓":[0,100],"↙":[-78,78],"←":[-100,0],"↖":[-78,-78]};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function auditTrack(title){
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
  const waitFor=async(expression,label,attempts=360)=>{for(let attempt=0;attempt<attempts;attempt++){if(await evaluate(expression).catch(()=>false))return;await delay(50)}throw new Error(`${title} timed out waiting for ${label}`)};
  const clickText=text=>evaluate(`(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(text)}));if(!button||button.disabled)return false;button.click();return true})()`);
  try{
    await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Log.enable")]);
    await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
    await send("Page.addScriptToEvaluateOnNewDocument",{source:`(()=>{
      const Native=globalThis.AudioContext||globalThis.webkitAudioContext;
      globalThis.__trackSfxAudit={decodes:0,starts:[],ended:0,resumes:0,fetchFailures:0};globalThis.__trackSfxGains=[];globalThis.__trackSfxContexts=[];
      const nativeFetch=globalThis.fetch;
      globalThis.fetch=function(input,...args){const requestUrl=input instanceof Request?input.url:String(input);if(__trackSfxAudit.fetchFailures===0&&requestUrl.includes("strike-hit-woom-max.mp3")){__trackSfxAudit.fetchFailures++;return Promise.resolve(new Response("",{status:503,statusText:"Injected retry audit"}))}return nativeFetch.call(this,input,...args)};
      if(!Native)return;
      const resume=Native.prototype.resume;
      Native.prototype.resume=function(...args){__trackSfxAudit.resumes++;return resume.apply(this,args)};
      const decode=Native.prototype.decodeAudioData;
      Native.prototype.decodeAudioData=function(...args){const result=decode.apply(this,args);if(result?.then)return result.then(buffer=>{__trackSfxAudit.decodes++;return buffer});return result};
      const createGain=Native.prototype.createGain;
      Native.prototype.createGain=function(){const gain=createGain.call(this);if(!__trackSfxContexts.includes(this))__trackSfxContexts.push(this);__trackSfxGains.push(gain);return gain};
      const create=Native.prototype.createBufferSource;
      Native.prototype.createBufferSource=function(){const source=create.call(this),start=source.start;source.start=function(...args){__trackSfxAudit.starts.push({duration:source.buffer?.duration??0,rate:source.playbackRate.value,gain:__trackSfxGains.at(-1)?.gain.value??0});source.addEventListener("ended",()=>__trackSfxAudit.ended++,{once:true});return start.apply(source,args)};return source};
    })()`});
    await send("Page.navigate",{url});
    await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기")&&!item.disabled)`,"main menu");
    assert.equal(await clickText("노래 고르기"),true);
    await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes(${JSON.stringify(title)})&&!item.disabled)`,"song choice");
    assert.equal(await clickText(title),true);
    await waitFor(`!![...document.querySelectorAll("button")].find(item=>item.textContent.includes("게임 시작")&&!item.disabled)`,"start button");
    assert.equal(await clickText("게임 시작"),true);
    await waitFor(`document.querySelector("main")?.classList.contains("phase-playing")`,"game play");
    for(let attempt=0;attempt<120&&!await evaluate(`globalThis.__trackSfxAudit.starts.some(item=>item.duration>.33&&item.duration<.35&&item.rate<1)`);attempt++){
      const arrow=await evaluate(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")?.trim().charAt(0)??null`);
      const key=keyForArrow[arrow];
      if(key){
        await evaluate(`window.dispatchEvent(new KeyboardEvent("keydown",{key:${JSON.stringify(key)},code:${JSON.stringify(key)}}))`);
        const center=await evaluate(`(()=>{const rect=document.querySelector(".arena")?.getBoundingClientRect();return rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:null})()`);
        const offset=offsetForArrow[arrow];
        if(center&&offset)await send("Input.dispatchMouseEvent",{type:"mouseMoved",x:center.x+offset[0],y:center.y+offset[1],button:"none",buttons:0,pointerType:"mouse"});
      }
      await delay(75);
    }
    const hitPlayed=await evaluate(`globalThis.__trackSfxAudit.starts.some(item=>item.duration>.33&&item.duration<.35&&item.rate<1)`);
    if(!hitPlayed){const state=await evaluate(`({audio:globalThis.__trackSfxAudit,score:document.querySelector(".hud > div:first-child strong")?.textContent,phase:document.querySelector("main")?.className,label:document.querySelector(".game-cube[aria-label]")?.getAttribute("aria-label"),feedback:document.querySelector(".feedback")?.textContent})`);assert.fail(`${title} did not play a hit sound: ${JSON.stringify(state)}`)}
    await waitFor(`globalThis.__trackSfxAudit.ended===globalThis.__trackSfxAudit.starts.length`,"sound cleanup");
    const startsBeforeSuspend=await evaluate(`globalThis.__trackSfxAudit.starts.length`);
    assert.equal(await evaluate(`(async()=>{const context=globalThis.__trackSfxContexts[0];if(!context)return "missing";await context.suspend();return context.state})()`),"suspended",`${title} could not suspend its SFX context`);
    for(let attempt=0;attempt<180&&!await evaluate(`globalThis.__trackSfxAudit.starts.length>${startsBeforeSuspend}`);attempt++){
      const arrow=await evaluate(`document.querySelector(".game-cube.is-lit[aria-label]")?.getAttribute("aria-label")?.trim().charAt(0)??null`);
      const key=keyForArrow[arrow];
      if(key){
        await evaluate(`window.dispatchEvent(new KeyboardEvent("keydown",{key:${JSON.stringify(key)},code:${JSON.stringify(key)}}))`);
        const center=await evaluate(`(()=>{const rect=document.querySelector(".arena")?.getBoundingClientRect();return rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:null})()`);
        const offset=offsetForArrow[arrow];
        if(center&&offset)await send("Input.dispatchMouseEvent",{type:"mouseMoved",x:center.x+offset[0],y:center.y+offset[1],button:"none",buttons:0,pointerType:"mouse"});
      }
      await delay(75);
    }
    await waitFor(`globalThis.__trackSfxAudit.starts.length>${startsBeforeSuspend}`,"post-suspension hit sound");
    await waitFor(`globalThis.__trackSfxAudit.ended===globalThis.__trackSfxAudit.starts.length`,"post-suspension sound cleanup");
    const audit=await evaluate(`({...globalThis.__trackSfxAudit,contextState:globalThis.__trackSfxContexts[0]?.state??"missing",score:document.querySelector(".hud > div:first-child strong")?.textContent??"",multiplier:document.querySelector(".hp-multiplier")?.textContent??"",musicVolume:document.querySelector("audio")?.volume??0})`);
    assert.equal(audit.decodes,3,`${title} decoded ${audit.decodes} SFX buffers`);
    assert.equal(audit.fetchFailures,1,`${title} did not exercise one recoverable SFX fetch failure`);
    assert.ok(audit.starts.some(item=>item.duration>.33&&item.duration<.35&&item.rate<1),`${title} did not play the hit buffer`);
    assert.ok(Math.abs((audit.starts.find(item=>item.rate<1)?.gain??0)-1.05)<.001,`${title} used the wrong soft-hit gain`);
    assert.equal(audit.contextState,"running",`${title} did not resume its suspended SFX context`);
    assert.ok(audit.resumes>=1,`${title} did not call AudioContext.resume after suspension`);
    assert.ok(audit.starts.length>startsBeforeSuspend,`${title} lost the first hit after SFX suspension`);
    assert.equal(audit.musicVolume,.72,`${title} changed the music volume during a hit`);
    assert.ok(Number(audit.score)>0,`${title} hit did not score`);
    assert.equal(audit.multiplier,"×2",`${title} did not preserve the combo across SFX suspension`);
    assert.deepEqual(errors,[]);
    return{title,score:Number(audit.score),musicVolume:audit.musicVolume,sfxStarts:audit.starts.length,fetchFailures:audit.fetchFailures,resumes:audit.resumes,contextState:audit.contextState,hit:audit.starts.find(item=>item.duration>.33&&item.duration<.35&&item.rate<1),errors};
  }finally{
    socket.close();
    await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
  }
}

const results=[];
for(const title of tracks)results.push(await auditTrack(title));
console.log(JSON.stringify(results));
