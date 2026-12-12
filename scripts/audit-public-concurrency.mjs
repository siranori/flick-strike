import assert from "node:assert/strict";

const origin=(process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/").replace(/\/$/,"");
const runId=Date.now();

async function runPool(count,concurrency,request){
  const results=new Array(count);
  let next=0;
  await Promise.all(Array.from({length:concurrency},async()=>{
    while(next<count){
      const index=next++;
      results[index]=await request(index);
    }
  }));
  return results;
}

async function measure(url){
  const started=performance.now();
  const response=await fetch(url,{cache:"no-store"});
  const firstByte=performance.now();
  const body=await response.arrayBuffer();
  const finished=performance.now();
  return{status:response.status,bytes:body.byteLength,ttfbMs:firstByte-started,totalMs:finished-started};
}

const pages=await runPool(16,8,index=>measure(`${origin}/?concurrency-page=${runId}-${index}`));
const audio=await runPool(8,4,index=>measure(`${origin}/flick-strike.mp3?concurrency-audio=${runId}-${index}`));
assert.ok(pages.every(item=>item.status===200&&item.bytes>1_000),`page concurrency failed: ${JSON.stringify(pages)}`);
assert.ok(audio.every(item=>item.status===200&&item.bytes>4_000_000),`audio concurrency failed: ${JSON.stringify(audio)}`);

const summarize=items=>({
  requests:items.length,
  averageTtfbMs:Math.round(items.reduce((sum,item)=>sum+item.ttfbMs,0)/items.length),
  maxTtfbMs:Math.round(Math.max(...items.map(item=>item.ttfbMs))),
  averageTotalMs:Math.round(items.reduce((sum,item)=>sum+item.totalMs,0)/items.length),
  maxTotalMs:Math.round(Math.max(...items.map(item=>item.totalMs))),
  bytes:items[0].bytes,
});

console.log(JSON.stringify({concurrency:"complete",pages:summarize(pages),audio:summarize(audio)}));
