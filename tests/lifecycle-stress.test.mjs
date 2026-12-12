import assert from "node:assert/strict";
import test from "node:test";
import {
  EXIT_PROGRESS,
  TUNNEL_PROMOTION_MAX_PROGRESS,
  lightFrameState,
  nextTileBorn,
  promotedTileBorn,
  queuedProgressFor,
  sensorCollisionReady,
  tileDurationForSongTime,
  timelineResumeShift,
  tunnelPreviewState,
} from "../app/game-math.ts";

function randomGenerator(seed){
  let value=seed>>>0;
  return()=>{
    value=(Math.imul(value,1664525)+1013904223)>>>0;
    return value/0x1_0000_0000;
  };
}

test("never rewinds a queued object when it becomes active",()=>{
  const random=randomGenerator(0x51ced),runs=100_000;
  let songElapsed=0,activeBorn=0,activeDuration=tileDurationForSongTime(songElapsed);

  for(let index=0;index<runs;index++){
    const queuedBorn=nextTileBorn(activeBorn,activeDuration);
    songElapsed+=500+random()*1200;
    const queuedDuration=tileDurationForSongTime(songElapsed);
    const normalExit=activeBorn+EXIT_PROGRESS*activeDuration;
    const stall=random()<.08?random()*8_000:random()*34;
    const now=normalExit+stall;
    const rawQueuedProgress=(now-queuedBorn)/queuedDuration;
    const lastRenderedQueued=queuedProgressFor(EXIT_PROGRESS,rawQueuedProgress);
    const promotedBorn=promotedTileBorn(now,queuedBorn,queuedDuration);
    const promotedProgress=(now-promotedBorn)/queuedDuration;

    assert.equal(lastRenderedQueued,rawQueuedProgress);
    assert.equal(promotedBorn,queuedBorn);
    assert.ok(Math.abs(promotedProgress-rawQueuedProgress)<1e-9,"promotion must preserve the rendered depth");

    activeBorn=promotedBorn;
    activeDuration=queuedDuration;
  }
});

test("keeps a queued tunnel on the exact same depth frame when it becomes active",()=>{
  const random=randomGenerator(0x71ae1),runs=100_000,duration=2_000;
  for(let index=0;index<runs;index++){
    const born=random()*100_000,now=born-1_200+random()*8_000;
    const preview=tunnelPreviewState((now-born)/duration);
    const promotedBorn=promotedTileBorn(now,born,duration,TUNNEL_PROMOTION_MAX_PROGRESS);
    const activeProgress=(now-promotedBorn)/duration;

    assert.equal(activeProgress,preview.progress,"promotion must not jump the ring depth");
    assert.equal(preview.visible,preview.progress>=-.5);
    assert.ok(preview.opacity>=.08&&preview.opacity<=1);
  }
});

test("never carries automatic-collision readiness across stale or new visual frames",()=>{
  const random=randomGenerator(0xc0111de);
  let presentedFor=null,tileId=1,lastSampleAt=1;

  for(let frameIndex=1;frameIndex<=100_000;frameIndex++){
    const now=frameIndex*1000/60;
    if(random()<.18)lastSampleAt=now;
    if(random()<.002)tileId+=1;
    const inWindow=random()<.42;
    const ready=sensorCollisionReady(true,false,true,lastSampleAt,now);
    const previous=presentedFor;
    const frame=lightFrameState(previous,tileId,inWindow&&ready);

    if(frame.mayJudge){
      assert.equal(previous,tileId,"the same tile must have presented light on the prior frame");
      assert.equal(inWindow,true);
      assert.equal(ready,true);
    }
    if(!inWindow||!ready)assert.deepEqual(frame,{presentedFor:null,mayJudge:false});
    presentedFor=frame.presentedFor;
  }
});

test("keeps music, active, and queued progress identical across every pause boundary",()=>{
  const random=randomGenerator(0xbacc0),runs=100_000;
  for(let index=0;index<runs;index++){
    const pausedAt=random()*100_000,pauseLength=random()*30_000,now=pausedAt+pauseLength;
    const activeBorn=pausedAt-2_000+random()*4_000,duration=1_400+random()*950;
    const queuedBorn=activeBorn+duration*(.35+random()*.55),musicEpoch=pausedAt-random()*90_000;
    const shift=timelineResumeShift(pausedAt,now);
    assert.ok(Math.abs((pausedAt-activeBorn)/duration-(now-(activeBorn+shift))/duration)<1e-12);
    assert.ok(Math.abs((pausedAt-queuedBorn)/duration-(now-(queuedBorn+shift))/duration)<1e-12);
    assert.ok(Math.abs((activeBorn+shift)-(musicEpoch+shift)-(activeBorn-musicEpoch))<1e-9);
    assert.ok(Math.abs((queuedBorn+shift)-(activeBorn+shift)-(queuedBorn-activeBorn))<1e-9);
  }
});
