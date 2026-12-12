import assert from "node:assert/strict";
import WebSocket from "ws";

const endpoint=process.env.CDP_ENDPOINT??"http://127.0.0.1:9223";
const url=process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/";
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

const target=await fetch(`${endpoint}/json/new?${encodeURIComponent("about:blank")}`,{method:"PUT"}).then(response=>response.json());
const socket=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{socket.once("open",resolve);socket.once("error",reject)});

let commandId=0,totalBytes=0;
const pending=new Map(),errors=[];
const send=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++commandId;
  pending.set(id,{resolve,reject});
  socket.send(JSON.stringify({id,method,params}));
});
socket.on("message",raw=>{
  const message=JSON.parse(raw.toString());
  if(message.id){
    const item=pending.get(message.id);
    if(!item)return;
    pending.delete(message.id);
    if(message.error)item.reject(new Error(message.error.message));else item.resolve(message.result);
  }else if(message.method==="Network.loadingFinished")totalBytes+=message.params.encodedDataLength??0;
  else if(message.method==="Runtime.exceptionThrown")errors.push(message.params.exceptionDetails?.text??"Runtime exception");
  else if(message.method==="Log.entryAdded"&&message.params.entry.level==="error")errors.push(message.params.entry.text);
});

try{
  await Promise.all([send("Page.enable"),send("Runtime.enable"),send("Network.enable"),send("Log.enable"),send("Performance.enable")]);
  await send("Network.setCacheDisabled",{cacheDisabled:true});
  await send("Network.emulateNetworkConditions",{offline:false,latency:80,downloadThroughput:625_000,uploadThroughput:250_000,connectionType:"cellular4g"});
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:3,mobile:true});
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`
    globalThis.__publicAudit={lcp:0,lcpElement:"",lcpUrl:"",cls:0,longTasks:0,interactiveAt:0};
    const captureInteractive=()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기"));if(button&&!button.disabled&&!globalThis.__publicAudit.interactiveAt)globalThis.__publicAudit.interactiveAt=performance.now()};
    new MutationObserver(captureInteractive).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:["disabled"]});
    document.addEventListener("DOMContentLoaded",captureInteractive,{once:true});
    new PerformanceObserver(list=>{for(const entry of list.getEntries()){globalThis.__publicAudit.lcp=entry.startTime;globalThis.__publicAudit.lcpElement=entry.element?.className||entry.element?.tagName||"";globalThis.__publicAudit.lcpUrl=entry.url||""}}).observe({type:"largest-contentful-paint",buffered:true});
    new PerformanceObserver(list=>{for(const entry of list.getEntries())if(!entry.hadRecentInput)globalThis.__publicAudit.cls+=entry.value}).observe({type:"layout-shift",buffered:true});
    new PerformanceObserver(list=>{globalThis.__publicAudit.longTasks+=list.getEntries().length}).observe({type:"longtask",buffered:true});
  `});
  const loaded=new Promise(resolve=>{
    const listener=raw=>{const message=JSON.parse(raw.toString());if(message.method==="Page.loadEventFired"){socket.off("message",listener);resolve()}};
    socket.on("message",listener);
  });
  await send("Page.navigate",{url});
  await loaded;
  await delay(2500);
  const result=await send("Runtime.evaluate",{expression:`(()=>{
    const navigation=performance.getEntriesByType("navigation")[0],button=[...document.querySelectorAll("button")].find(item=>item.textContent.includes("노래 고르기"));
    const timing=navigation?{dns:Math.round(navigation.domainLookupEnd-navigation.domainLookupStart),connect:Math.round(navigation.connectEnd-navigation.connectStart),ttfb:Math.round(navigation.responseStart-navigation.requestStart),download:Math.round(navigation.responseEnd-navigation.responseStart)}:null;
    return {title:document.title,ready:document.readyState,interactive:!!button&&!button.disabled,...__publicAudit,timing,domContentLoaded:navigation?.domContentLoadedEventEnd??0,load:navigation?.loadEventEnd??0,scrollX:document.documentElement.scrollWidth-innerWidth,scrollY:document.documentElement.scrollHeight-innerHeight,nodes:document.body.querySelectorAll("*").length,headNodes:document.head.querySelectorAll("*").length};
  })()`,returnByValue:true});
  const metrics=await send("Performance.getMetrics");
  const values=Object.fromEntries(metrics.metrics.map(item=>[item.name,item.value]));
  const report={...result.result.value,transferMB:Number((totalBytes/1_000_000).toFixed(2)),heapMB:Number(((values.JSHeapUsedSize??0)/1_000_000).toFixed(2)),errors};
  console.log(JSON.stringify(report));
  assert.equal(report.title,"FLICK/STRIKE — 8방향 리듬게임");
  assert.equal(report.ready,"complete");
  assert.equal(report.interactive,true);
  assert.ok(report.interactiveAt>0&&report.interactiveAt<6000,`mobile controls became interactive at ${report.interactiveAt}ms`);
  assert.ok(report.scrollX<=1&&report.scrollY<=1,`unexpected page overflow ${report.scrollX}×${report.scrollY}`);
  assert.ok(report.lcp<6000,`mobile 4G LCP ${report.lcp}ms exceeds 6s cold-edge budget`);
  assert.ok(report.cls<.1,`CLS ${report.cls} exceeds 0.1`);
  assert.ok(report.longTasks<=1,`mobile startup produced ${report.longTasks} long tasks`);
  assert.ok(report.transferMB<=.25,`mobile startup transferred ${report.transferMB}MB`);
  assert.ok(report.heapMB<8,`mobile startup used ${report.heapMB}MB of JavaScript heap`);
  assert.ok(report.nodes<110,`mobile startup created ${report.nodes} DOM nodes`);
  assert.deepEqual(errors,[]);
}finally{
  socket.close();
  await fetch(`${endpoint}/json/close/${target.id}`).catch(()=>{});
}
