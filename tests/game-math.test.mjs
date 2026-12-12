import assert from "node:assert/strict";
import test from "node:test";
import { angleDelta, ballCollisionRadius, ballOffsetForTilt, beatAlignedBorn, CHART_TIER_PATTERN, circlePolygonMetrics, collisionAxisDirection, collisionFaceSelector, comboMultiplier, comboScore, cubeGlowAt, cubeRollForDirection, directionVector, EXIT_PROGRESS, faceLightAt, faceLightPositionFor, formatGameTime, HIT_END, HIT_INPUT_LOCK_MS, HIT_PEAK, HIT_START, hitBaseScore, hitRecoveryForSpeed, hpAfterChange, inputLockDuration, judgmentFitsSong, judgmentLabel, lightFrameState, MAX_HP, MISS_INPUT_LOCK_MS, MUSIC_BEAT_MS, MUSIC_BEAT_OFFSET_MS, MUSIC_GAMEPLAY_END_MS, musicEpochFromPlayback, musicGameplayEnded, musicHighlightAt, musicPulseAt, nextTileBorn, nonRepeatingDirectionIndex, objectZForProgress, orientationTiltTarget, pathSpreadForProgress, PROMOTION_MAX_PROGRESS, promotedTileBorn, queuedProgressFor, renderFrameDue, renderedProgressFor, ringGridPoint, ringPointAt, sceneAnglesForTilt, SCREEN_ROTATION_DEBOUNCE_MS, sensorCollisionReady, SENSOR_LIVE_GAP_MS, sensorSampleFresh, sequencedTileBorn, shouldHandleScreenRotation, shouldResetSensorBaseline, shouldSpawnTunnel, shouldSpawnTunnelForTrack, shouldSpawnWall, shouldSpawnWallForTrack, smoothingAlpha, songDifficultyAt, spawnRatioFor, START_HP, STRONG_HIT_SPEED, sweptCirclePolygonTouching, TARGET_RENDER_FRAME_MS, tileDurationForSongTime, timelineResumeShift, TRACK_GAMEPLAY_ENDS, TRACK_SPEED_CURVES, TUNNEL_CONTACT_DEPTH, TUNNEL_DURATION_MS, TUNNEL_PROMOTION_MAX_PROGRESS, TUNNEL_RING_COUNT, TUNNEL_RING_INNER_RADIUS, tunnelBallClear, tunnelRingAtContact, tunnelRingZForProgress, tunnelTravelDistanceForCubeDuration, vectorDirection, WALL_CONTACT_END, WALL_CONTACT_START, WALL_PROMOTION_MAX_PROGRESS, wallCutoutVerticesFor, wallEscapeDirection, wallGeometryFor, wallGlowAt, wallVerticesFor, wallZForProgress } from "../app/game-math.ts";
import { TUNNEL_CLEAR_MIN_PASSES, tunnelClearedForPasses, tunnelDamageForPasses, tunnelPreviewState, tunnelScoreForPasses } from "../app/game-math.ts";

const square=[{x:-10,y:-10},{x:10,y:-10},{x:10,y:10},{x:-10,y:10}];

test("maps each arrow to the face the ball must strike",()=>{
  assert.deepEqual({
    up:collisionFaceSelector("up"),
    upRight:collisionFaceSelector("up-right"),
    down:collisionFaceSelector("down"),
    downRight:collisionFaceSelector("down-right"),
    downLeft:collisionFaceSelector("down-left"),
    left:collisionFaceSelector("left"),
    right:collisionFaceSelector("right"),
    upLeft:collisionFaceSelector("up-left"),
  },{up:".cube-bottom",upRight:".cube-bottom",down:".cube-top",downRight:".cube-top",downLeft:".cube-top",left:".cube-right",right:".cube-left",upLeft:".cube-bottom"});
});

test("keeps the intentionally reversed swipe directions",()=>{
  assert.equal(vectorDirection(50,2),"left");
  assert.equal(vectorDirection(-50,2),"right");
  assert.equal(vectorDirection(2,50),"up");
  assert.equal(vectorDirection(2,-50),"down");
  assert.equal(vectorDirection(50,50),"up-left");
  assert.equal(vectorDirection(-50,50),"up-right");
  assert.equal(vectorDirection(50,-50),"down-left");
  assert.equal(vectorDirection(-50,-50),"down-right");
});

test("lets touch dragging reach every moving-ring grid point",()=>{
  for(let index=0;index<9;index++){
    const point=ringPointAt(index,index,0),target={x:-(point.y+10)/7.2,y:point.x/7.2},offset=ballOffsetForTilt(target.x,target.y);
    assert.ok(Math.abs(offset.x-point.x)<1e-12);
    assert.ok(Math.abs(offset.y-point.y)<1e-12);
  }
});

test("uses equal-radius lanes and matching diagonal cube rolls",()=>{
  const expected={up:[0,-1,0],"up-right":[1,-1,45],right:[1,0,0],"down-right":[1,1,-45],down:[0,1,0],"down-left":[-1,1,45],left:[-1,0,0],"up-left":[-1,-1,-45]};
  for(const [direction,[signX,signY,roll]] of Object.entries(expected)){
    const vector=directionVector(direction);
    assert.ok(Math.abs(Math.hypot(vector.x,vector.y)-1)<1e-12);
    assert.equal(Math.sign(vector.x),signX);
    assert.equal(Math.sign(vector.y),signY);
    assert.equal(cubeRollForDirection(direction),roll);
  }
  assert.deepEqual(["up","up-right","up-left"].map(collisionAxisDirection),["up","up","up"]);
  assert.deepEqual(["down","down-right","down-left"].map(collisionAxisDirection),["down","down","down"]);
  assert.deepEqual([collisionAxisDirection("left"),collisionAxisDirection("right")],["left","right"]);
});

test("schedules separated four-sided wall obstacles",()=>{
  assert.deepEqual(Array.from({length:12},(_,i)=>shouldSpawnWall(i+1)),[false,false,false,true,false,false,false,true,false,false,false,true]);
  assert.deepEqual({up:wallEscapeDirection("up"),down:wallEscapeDirection("down"),left:wallEscapeDirection("left"),right:wallEscapeDirection("right")},{up:"down",down:"up",left:"right",right:"left"});
});

test("schedules a two-second open ring tunnel",()=>{
  assert.equal(TUNNEL_DURATION_MS,2000);
  assert.equal(TUNNEL_RING_COUNT,7);
  assert.deepEqual(Array.from({length:20},(_,i)=>shouldSpawnTunnel(i+1)).filter(Boolean).length,2);
  assert.equal(shouldSpawnTunnel(10),true);
  assert.equal(shouldSpawnTunnel(20),true);
  assert.equal(shouldSpawnTunnel(12),false);
  const cubeDuration=2350,travelDistance=tunnelTravelDistanceForCubeDuration(cubeDuration),contactProgress=.5+.42*3/(TUNNEL_RING_COUNT-1);
  assert.ok(Math.abs(travelDistance/TUNNEL_DURATION_MS-2200/cubeDuration)<1e-12,"rings and cubes share one world-space speed");
  assert.ok(Math.abs(tunnelRingZForProgress(contactProgress,3,travelDistance))<1e-12);
  assert.ok(Math.abs(tunnelRingZForProgress(1,3,travelDistance)-tunnelRingZForProgress(0,3,travelDistance)-travelDistance)<1e-12);
  assert.equal(tunnelRingAtContact(contactProgress,travelDistance),true);
  assert.equal(tunnelRingAtContact(0,travelDistance),false);
  assert.equal(tunnelBallClear(0,0,10),true);
  assert.equal(tunnelBallClear(TUNNEL_RING_INNER_RADIUS-9,0,10),false);
  assert.equal(TUNNEL_CONTACT_DEPTH,90);
});

test("keeps rings and queued targets visible together but separates their contact depths",()=>{
  const cubeDuration=2350,cubeBorn=1000,tunnelBorn=sequencedTileBorn(cubeBorn,cubeDuration,false,true);
  assert.equal(tunnelBorn,cubeBorn+cubeDuration*.82);
  const tunnelProgressAtCubeMiss=(EXIT_PROGRESS-.82)*cubeDuration/TUNNEL_DURATION_MS;
  assert.ok(tunnelProgressAtCubeMiss<.5,"the first ring cannot reach the ball before the cube exits");
  const fastestCubeDuration=1400,nextCubeBorn=sequencedTileBorn(0,TUNNEL_DURATION_MS,true,false);
  const cubeProgressAtTunnelEnd=(TUNNEL_DURATION_MS-nextCubeBorn)/fastestCubeDuration;
  assert.ok(cubeProgressAtTunnelEnd<HIT_START,"the queued cube cannot become hittable during the tunnel");
  assert.equal(TUNNEL_PROMOTION_MAX_PROGRESS,.12);
  assert.ok(TUNNEL_PROMOTION_MAX_PROGRESS<.5,"promoting a tunnel cannot skip its first ring");
  assert.deepEqual(tunnelPreviewState(-.6),{progress:-.6,opacity:.08,visible:false});
  assert.deepEqual(tunnelPreviewState(-.25),{progress:-.25,opacity:.5,visible:true});
  assert.deepEqual(tunnelPreviewState(.8),{progress:.8,opacity:1,visible:true});
});

test("judges a tunnel after all seven rings by the number passed",()=>{
  assert.equal(TUNNEL_CLEAR_MIN_PASSES,4);
  assert.equal(tunnelClearedForPasses(3),false);
  assert.equal(tunnelClearedForPasses(4),true);
  assert.equal(tunnelClearedForPasses(7),true);
  assert.equal(tunnelDamageForPasses(0),36);
  assert.equal(tunnelDamageForPasses(4),20);
});

test("uses shorter rests and a distinct authored speed curve for every song",()=>{
  assert.deepEqual(CHART_TIER_PATTERN,[1,3,2,4]);
  assert.deepEqual(TRACK_SPEED_CURVES.map(curve=>curve[0]),[.45,.68,.55,.45]);
  assert.deepEqual(TRACK_SPEED_CURVES.map(curve=>curve.at(-1)),[.98,1,.92,1]);
  for(let pattern=0;pattern<4;pattern++){
    const curve=TRACK_SPEED_CURVES[pattern];
    curve.forEach((expected,index)=>assert.ok(Math.abs(songDifficultyAt(TRACK_GAMEPLAY_ENDS[pattern]*index/(curve.length-1),pattern)-expected)<1e-12));
    assert.ok(Math.min(...curve)>=.45,"no song drops into the old long, near-idle rest");
    assert.ok(songDifficultyAt(TRACK_GAMEPLAY_ENDS[pattern]-1,pattern)>.919,"every soundtrack finishes at high intensity");
  }
  assert.equal(tileDurationForSongTime(0,0),1923);
  assert.equal(tileDurationForSongTime(0,1),1704);
  assert.equal(tileDurationForSongTime(0,2),1828);
  assert.equal(tileDurationForSongTime(0,3),1923);
  for(let pattern=0;pattern<4;pattern++)assert.equal(tileDurationForSongTime(TRACK_GAMEPLAY_ENDS[pattern],pattern),pattern===2?1476:pattern===0?1419:1400);
});

test("restores the morning track-specific sequential obstacle rules",()=>{
  assert.equal(shouldSpawnWallForTrack(4,2,0,0),true,"Flick Strike keeps its fourth-object wall");
  assert.equal(shouldSpawnTunnelForTrack(10,2,0,0),true,"Flick Strike keeps its tenth-object ring");
  assert.equal(shouldSpawnWallForTrack(4,4,60_000,1),false,"Neon Collision never creates walls");
  assert.equal(shouldSpawnTunnelForTrack(6,2,0,2),true,"Moonstep creates a ring every sixth object");
  assert.equal(shouldSpawnTunnelForTrack(10,4,60_000,2),false,"Moonstep does not stack the generic tenth-object ring");
  assert.equal(shouldSpawnWallForTrack(6,2,0,3),true,"Chasing the Signal creates a wall every third object");
  assert.equal(shouldSpawnTunnelForTrack(10,2,0,3),true,"Chasing the Signal retains the base ring pattern");
});

test("adds the morning hard and very-hard obstacle variants only during intense sections",()=>{
  assert.equal(shouldSpawnWallForTrack(7,3,0,0),false);
  assert.equal(shouldSpawnWallForTrack(7,3,TRACK_GAMEPLAY_ENDS[0]*2/15,0),true);
  assert.equal(shouldSpawnTunnelForTrack(15,2,0,0),false);
  assert.equal(shouldSpawnTunnelForTrack(15,3,0,0),true);
  assert.equal(shouldSpawnTunnelForTrack(15,3,TRACK_GAMEPLAY_ENDS[0]*2/15,0),true);
  assert.equal(shouldSpawnWallForTrack(6,4,TRACK_GAMEPLAY_ENDS[0]*2/15,0),true);
  assert.equal(shouldSpawnTunnelForTrack(13,4,TRACK_GAMEPLAY_ENDS[0]*2/15,0),true);
});

test("lets the morning random selector reach every direction except the previous one",()=>{
  for(const count of [4,8])for(let previous=0;previous<count;previous++){
    const seen=new Set(Array.from({length:10_000},(_,index)=>nonRepeatingDirectionIndex(index/10_000,previous,count)));
    assert.equal(seen.has(previous),false);
    assert.equal(seen.size,count-1);
  }
});

test("keeps the morning spawn cadence responsive to each song's live speed curve",()=>{
  for(let pattern=0;pattern<4;pattern++)for(let level=1;level<=4;level++){
    const calmDuration=tileDurationForSongTime(0,pattern),peakDuration=tileDurationForSongTime(TRACK_GAMEPLAY_ENDS[pattern],pattern);
    const calmInterval=calmDuration*spawnRatioFor(level,0,false,false,pattern),peakInterval=peakDuration*spawnRatioFor(level,TRACK_GAMEPLAY_ENDS[pattern],false,false,pattern);
    assert.ok(peakInterval<calmInterval);
  }
});

test("keeps the morning difficulty spacing and ring lead-in",()=>{
  const calm=0;
  assert.deepEqual([1,2,3,4].map(level=>spawnRatioFor(level,calm,false,true)),[.88,.82,.8,.78]);
  assert.deepEqual([1,2,3,4].map(level=>spawnRatioFor(level,calm,true,false)),[.62,.55,.54,.52]);
  for(let level=1;level<=4;level++){
    const duration=tileDurationForSongTime(calm,0),firstRingContact=spawnRatioFor(level,calm,false,true,0)*duration+TUNNEL_DURATION_MS*.5;
    assert.ok(firstRingContact-duration*EXIT_PROGRESS>40,"the first ring remains behind an exiting cube");
  }
});

test("keeps every sequential song pattern denser at each higher level",()=>{
  const eventCount=(pattern,difficulty)=>{
    let born=0,tile=1,count=0;
    while(born<TRACK_GAMEPLAY_ENDS[pattern]){
      const tunnel=shouldSpawnTunnelForTrack(tile,difficulty,born,pattern),duration=tunnel?TUNNEL_DURATION_MS:tileDurationForSongTime(born,pattern),nextTunnel=shouldSpawnTunnelForTrack(tile+1,difficulty,born,pattern);
      born+=duration*spawnRatioFor(difficulty,born,tunnel,nextTunnel,pattern);tile+=1;count+=1;
    }
    return count;
  };
  for(let pattern=0;pattern<TRACK_GAMEPLAY_ENDS.length;pattern++){
    const counts=[1,2,3,4].map(level=>eventCount(pattern,level));
    for(let level=1;level<counts.length;level++)assert.ok(counts[level]>counts[level-1],`track ${pattern} level ${level+1} must exceed level ${level}`);
  }
});

test("maps hard rings to a reachable 3 by 3 path",()=>{
  assert.deepEqual(ringGridPoint(0),{x:-68,y:-68});
  assert.deepEqual(ringGridPoint(4),{x:0,y:0});
  assert.deepEqual(ringGridPoint(8),{x:68,y:68});
  assert.deepEqual(ringPointAt(0,8,0),{x:-68,y:-68});
  assert.deepEqual(ringPointAt(0,8,TUNNEL_RING_COUNT-1),{x:68,y:68});
  assert.deepEqual(ringPointAt(0,8,3),{x:0,y:0});
  const point=ringGridPoint(2);
  assert.equal(tunnelBallClear(point.x,point.y,10,point.x,point.y),true);
  assert.equal(tunnelBallClear(0,0,10,point.x,point.y),false);
});

test("aligns every judgment target to the 150 BPM music grid",()=>{
  const epoch=1000,duration=2350,proposedBorn=3120;
  const born=beatAlignedBorn(proposedBorn,duration,epoch);
  const target=born+duration*HIT_PEAK;
  assert.equal(MUSIC_BEAT_MS,400);
  assert.equal(MUSIC_BEAT_OFFSET_MS,225);
  assert.ok(target>=proposedBorn+duration*HIT_PEAK);
  assert.ok(Math.abs((target-epoch-MUSIC_BEAT_OFFSET_MS)/MUSIC_BEAT_MS-Math.round((target-epoch-MUSIC_BEAT_OFFSET_MS)/MUSIC_BEAT_MS))<1e-12);
  const wallBorn=beatAlignedBorn(proposedBorn,duration,epoch,1);
  assert.ok(Math.abs((wallBorn+duration-epoch-MUSIC_BEAT_OFFSET_MS)/MUSIC_BEAT_MS-Math.round((wallBorn+duration-epoch-MUSIC_BEAT_OFFSET_MS)/MUSIC_BEAT_MS))<1e-12);
});

test("creates a short pulse on every beat and a stronger pulse every four beats",()=>{
  const epoch=1000,firstBeat=epoch+MUSIC_BEAT_OFFSET_MS;
  assert.deepEqual(musicPulseAt(firstBeat-1,epoch),{pulse:0,downbeat:0,accent:0});
  assert.deepEqual(musicPulseAt(firstBeat,epoch),{pulse:1,downbeat:1,accent:0});
  const second=musicPulseAt(firstBeat+MUSIC_BEAT_MS,epoch);
  assert.equal(second.pulse,1);assert.equal(second.downbeat,0);assert.equal(second.accent,1);
  assert.equal(musicPulseAt(firstBeat+MUSIC_BEAT_MS*.72,epoch).pulse,0);
  assert.deepEqual(musicPulseAt(firstBeat+MUSIC_BEAT_MS*4,epoch),{pulse:1,downbeat:1,accent:1});
});

test("uses the sung choruses and drops as the authored rainbow highlights",()=>{
  assert.equal(musicHighlightAt(0),null);
  assert.equal(musicHighlightAt(41_200),"chorus");
  assert.equal(musicHighlightAt(55_600),"drop");
  assert.equal(musicHighlightAt(68_300),null);
  assert.equal(musicHighlightAt(94_000),"chorus");
  assert.equal(musicHighlightAt(120_000),null,"the bridge remains a visual rest");
  assert.equal(musicHighlightAt(130_000),"drop");
  assert.equal(musicHighlightAt(155_000),null,"the final buildup keeps contrast before the last chorus");
  assert.equal(musicHighlightAt(162_000),"chorus");
  assert.equal(musicHighlightAt(177_000),null);
  assert.equal(musicHighlightAt(36_100,1),"drop");
  assert.equal(musicHighlightAt(70_000,1),null,"Neon Collision rests during its short break");
  assert.equal(musicHighlightAt(90_000,1),"chorus");
  assert.equal(musicHighlightAt(114_699,1),"chorus");
  assert.equal(musicHighlightAt(114_700,1),null);
  assert.equal(musicHighlightAt(50_000,2),"chorus");
  assert.equal(musicHighlightAt(80_000,2),null,"Moonstep keeps contrast through its command break");
  assert.equal(musicHighlightAt(240_000,3),"chorus");
  assert.equal(musicHighlightAt(275_000,3),"drop");
  assert.equal(musicHighlightAt(300_000,3),null,"the endurance outro does not restart the opening highlight map");
});

test("formats the soundtrack clock without an extra label",()=>{
  assert.equal(formatGameTime(193),"03:13");
  assert.equal(formatGameTime(60),"01:00");
  assert.equal(formatGameTime(-4),"00:00");
});

test("stops gameplay at the audible end before the trailing silence",()=>{
  assert.equal(MUSIC_GAMEPLAY_END_MS,191_800);
  assert.equal(musicGameplayEnded(191.799),false);
  assert.equal(musicGameplayEnded(191.8),true);
  assert.equal(musicGameplayEnded(193.04),true);
  assert.equal(musicGameplayEnded(114.699,TRACK_GAMEPLAY_ENDS[1]),false);
  assert.equal(musicGameplayEnded(114.7,TRACK_GAMEPLAY_ENDS[1]),true);
});

test("does not schedule a judgment after the soundtrack boundary",()=>{
  assert.equal(judgmentFitsSong(110_000,4_000,.98,114_700),true);
  assert.equal(judgmentFitsSong(110_800,4_000,.98,114_700),false);
  assert.equal(judgmentFitsSong(112_700,2_000,1,114_700),true);
  assert.equal(judgmentFitsSong(112_701,2_000,1,114_700),false);
  assert.equal(judgmentFitsSong(Number.NaN,2_000,1,114_700),false);
});

test("uses one multiplier step per combo and caps it at eight times",()=>{
  assert.equal(comboMultiplier(0),1);
  assert.equal(comboMultiplier(1),1);
  assert.equal(comboMultiplier(2),2);
  assert.equal(comboMultiplier(7),7);
  assert.equal(comboMultiplier(8),8);
  assert.equal(comboMultiplier(80),8);
  assert.equal(comboScore(100,8),800);
  assert.equal(hitBaseScore(100,false),100);
  assert.equal(hitBaseScore(100,true),110);
  assert.equal(comboScore(hitBaseScore(100,true),8),880);
});

test("scores only cleared tunnels by the number of rings passed",()=>{
  assert.equal(tunnelScoreForPasses(3),0);
  assert.equal(tunnelScoreForPasses(4),40);
  assert.equal(tunnelScoreForPasses(5),70);
  assert.equal(tunnelScoreForPasses(6),100);
  assert.equal(tunnelScoreForPasses(7),110);
  assert.equal(judgmentLabel(40),"GOOD");
  assert.equal(judgmentLabel(70),"GREAT");
  assert.equal(judgmentLabel(100),"PERFECT");
  assert.equal(judgmentLabel(110),"PERFECT");
});

test("keeps recovery and damage inside the hidden HP gauge limits",()=>{
  assert.equal(START_HP,70);
  assert.equal(MAX_HP,100);
  assert.equal(hpAfterChange(70,6),76);
  assert.equal(hpAfterChange(98,6),100);
  assert.equal(hpAfterChange(20,-28),0);
});

test("recovers six HP for a forceful ball strike and three for a soft strike",()=>{
  assert.equal(hitRecoveryForSpeed(STRONG_HIT_SPEED-.001),3);
  assert.equal(hitRecoveryForSpeed(STRONG_HIT_SPEED),6);
  assert.equal(hitRecoveryForSpeed(1.2),6);
});

test("blocks the neutral ball while leaving a reachable opposite-side gap",()=>{
  const escaped={up:{x:0,y:100},down:{x:0,y:-120},left:{x:110,y:-10},right:{x:-110,y:-10}};
  for(const side of ["up","down","left","right"]){
    const geometry=wallGeometryFor(side),polygon=wallVerticesFor(side).map(point=>({x:geometry.x+(point.x/100-.5)*geometry.width,y:geometry.y+(point.y/100-.5)*geometry.height}));
    assert.equal(polygon.length,3);
    assert.equal(circlePolygonMetrics({x:0,y:-10},10,polygon).touching,true);
    assert.equal(circlePolygonMetrics(escaped[side],10,polygon).touching,false);
  }
  assert.equal(WALL_CONTACT_START,.975);
  assert.equal(WALL_CONTACT_END,1.025);
  assert.ok(WALL_CONTACT_START<HIT_PEAK&&HIT_PEAK<WALL_CONTACT_END);
});

test("brightens an approaching wall continuously before contact",()=>{
  const samples=[-.5,-.25,0,.25,.5,.75,WALL_PROMOTION_MAX_PROGRESS,WALL_CONTACT_START].map(wallGlowAt);
  assert.equal(samples[0],.15);
  assert.equal(samples.at(-1),1);
  for(let index=1;index<samples.length;index++)assert.ok(samples[index]>samples[index-1]);
  assert.ok(Math.abs(wallGlowAt(WALL_PROMOTION_MAX_PROGRESS-.001)-wallGlowAt(WALL_PROMOTION_MAX_PROGRESS+.001))<.002);
});

test("uses each outward-pointing half of the matching diamond",()=>{
  assert.deepEqual(wallVerticesFor("up"),[{x:50,y:0},{x:100,y:100},{x:0,y:100}]);
  assert.deepEqual(wallVerticesFor("down"),[{x:0,y:0},{x:100,y:0},{x:50,y:100}]);
  assert.deepEqual(wallVerticesFor("left"),[{x:0,y:50},{x:100,y:0},{x:100,y:100}]);
  assert.deepEqual(wallVerticesFor("right"),[{x:0,y:0},{x:100,y:50},{x:0,y:100}]);
});

test("builds each quarter-gap wall as one concave diamond polygon",()=>{
  const gaps={
    "up-left":{safe:{x:-70,y:-70},blocked:{x:70,y:70}},
    "up-right":{safe:{x:70,y:-70},blocked:{x:-70,y:70}},
    "down-left":{safe:{x:-70,y:70},blocked:{x:70,y:-70}},
    "down-right":{safe:{x:70,y:70},blocked:{x:-70,y:-70}},
  };
  for(const [gap,points] of Object.entries(gaps)){
    const polygon=wallCutoutVerticesFor(gap).map(point=>({x:(point.x/100-.5)*460,y:(point.y/100-.5)*460}));
    assert.equal(polygon.length,5);
    assert.equal(circlePolygonMetrics(points.safe,10,polygon).touching,false);
    assert.equal(circlePolygonMetrics(points.blocked,10,polygon).touching,true);
    assert.equal(circlePolygonMetrics({x:0,y:0},10,polygon).touching,true);
  }
});

test("starts triangular walls deeper and smaller before meeting the ball plane",()=>{
  assert.equal(wallZForProgress(0),-3400);
  assert.equal(wallZForProgress(.5),-1700);
  assert.equal(Math.abs(wallZForProgress(1)),0);
  assert.ok(wallZForProgress(.25)<objectZForProgress(.25));
  assert.equal(wallZForProgress(-.22),-4148);
  assert.equal(wallZForProgress(EXIT_PROGRESS),820);
});

test("lights only inside the preferred judgment window",()=>{
  assert.equal(HIT_START,.72);
  assert.equal(HIT_PEAK,.98);
  assert.equal(HIT_END,1.08);
  assert.equal(faceLightAt(HIT_START-.001),0);
  assert.equal(faceLightAt(HIT_START),.12);
  assert.equal(faceLightAt(HIT_PEAK),1);
  assert.ok(faceLightAt(HIT_END-.001)>0);
  assert.equal(faceLightAt(HIT_END),0);
  assert.equal(faceLightAt(HIT_END+.001),0);
});

test("keeps cube glow synchronized to the same judgment window",()=>{
  assert.equal(cubeGlowAt(HIT_START-.001),0);
  assert.equal(cubeGlowAt(HIT_START),.04);
  assert.ok(cubeGlowAt(.85)>cubeGlowAt(HIT_START));
  assert.equal(cubeGlowAt(HIT_PEAK),1);
  assert.ok(cubeGlowAt(1.03)<cubeGlowAt(HIT_PEAK));
  assert.equal(cubeGlowAt(HIT_END),.04);
  assert.equal(cubeGlowAt(HIT_END+.001),0);
});

test("keeps both glow curves monotonic around the shared perfect peak",()=>{
  for(const light of [faceLightAt,cubeGlowAt]){
    let previous=light(HIT_START);
    for(let step=1;step<=1000;step++){
      const value=light(HIT_START+(HIT_PEAK-HIT_START)*step/1000);
      assert.ok(Number.isFinite(value)&&value>=previous-1e-12&&value<=1);
      previous=value;
    }
    assert.equal(previous,1);
    for(let step=1;step<=1000;step++){
      const value=light(HIT_PEAK+(HIT_END-HIT_PEAK)*step/1000);
      assert.ok(Number.isFinite(value)&&value<=previous+1e-12&&value>=0);
      previous=value;
    }
  }
});

test("requires one presented light frame before collision judgment",()=>{
  const first=lightFrameState(null,101,true);
  assert.deepEqual(first,{presentedFor:101,mayJudge:false});
  assert.deepEqual(lightFrameState(first.presentedFor,101,true),{presentedFor:101,mayJudge:true});
  assert.deepEqual(lightFrameState(first.presentedFor,102,true),{presentedFor:102,mayJudge:false});
  assert.deepEqual(lightFrameState(null,101,false),{presentedFor:null,mayJudge:false});
  assert.deepEqual(lightFrameState(first.presentedFor,101,false),{presentedFor:null,mayJudge:false});
  assert.deepEqual(lightFrameState(lightFrameState(first.presentedFor,101,false).presentedFor,101,true),{presentedFor:101,mayJudge:false});
});

test("does not carry a presented collision frame into the next tile",()=>{
  let light=lightFrameState(null,41,true);
  light=lightFrameState(light.presentedFor,41,true);
  assert.equal(light.mayJudge,true);
  assert.equal(renderedProgressFor(42,41,.9),null);
  light=lightFrameState(light.presentedFor,42,false);
  assert.deepEqual(light,{presentedFor:null,mayJudge:false});
  light=lightFrameState(light.presentedFor,42,true);
  assert.deepEqual(light,{presentedFor:42,mayJudge:false});
  assert.equal(lightFrameState(light.presentedFor,42,true).mayJudge,true);
});

test("uses exact circle-to-face contact at edges and corners",()=>{
  assert.equal(circlePolygonMetrics({x:0,y:0},5,square).touching,true);
  assert.equal(circlePolygonMetrics({x:15,y:0},5,square).touching,true);
  assert.equal(circlePolygonMetrics({x:15.001,y:0},5,square).touching,false);
  assert.equal(circlePolygonMetrics({x:13,y:14},5,square).touching,true);
  assert.equal(circlePolygonMetrics({x:14,y:14},5,square).touching,false);
});

test("detects a fast ball crossing between rendered frames without widening the face",()=>{
  assert.equal(sweptCirclePolygonTouching({x:-30,y:0},{x:30,y:0},2,square),true);
  assert.equal(sweptCirclePolygonTouching({x:-30,y:12},{x:30,y:12},2,square),true,"exact tangency counts");
  assert.equal(sweptCirclePolygonTouching({x:-30,y:12.001},{x:30,y:12.001},2,square),false,"no tolerance halo is added");
  assert.equal(sweptCirclePolygonTouching({x:-30,y:20},{x:30,y:20},2,square),false);
  assert.equal(sweptCirclePolygonTouching({x:-30,y:-30},{x:-20,y:-20},2,square),false);
});

test("keeps circle contact invariant across rotated face projections",()=>{
  const rotate=(point,angle)=>({x:point.x*Math.cos(angle)-point.y*Math.sin(angle)+37,y:point.x*Math.sin(angle)+point.y*Math.cos(angle)-19});
  for(const angle of [0,Math.PI/9,Math.PI/4,Math.PI/2,Math.PI*1.37]){
    const polygon=square.map(point=>rotate(point,angle)),center=rotate({x:14.5,y:0},angle);
    assert.equal(circlePolygonMetrics(center,4.6,polygon).touching,true);
    assert.equal(circlePolygonMetrics(center,4.4,polygon).touching,false);
  }
});

test("keeps exact contact on perspective-skewed cube faces",()=>{
  const faces=[
    [{x:-24,y:-13},{x:18,y:-9},{x:12,y:16},{x:-15,y:11}],
    [{x:-9,y:-25},{x:15,y:-14},{x:22,y:12},{x:-17,y:19}],
    [{x:-31,y:-5},{x:28,y:-17},{x:19,y:8},{x:-25,y:21}],
  ];
  for(const polygon of faces)for(let edge=0;edge<polygon.length;edge++){
    const a=polygon[edge],b=polygon[(edge+1)%polygon.length],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy),mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2},out={x:dy/length,y:-dx/length},radius=3;
    const touching={x:mid.x+out.x*radius,y:mid.y+out.y*radius};
    const clear={x:mid.x+out.x*(radius+.001),y:mid.y+out.y*(radius+.001)};
    assert.equal(circlePolygonMetrics(touching,radius,polygon).touching,true);
    assert.equal(circlePolygonMetrics(clear,radius,polygon).touching,false);
  }
});

test("keeps numerical tangency exact across screen positions and perspective scales",()=>{
  const base=[{x:-24,y:-13},{x:18,y:-9},{x:12,y:16},{x:-15,y:11}],radius=6;
  for(const scale of [.25,1,4,12])for(const offset of [{x:0,y:0},{x:390,y:844},{x:1280,y:720},{x:-240,y:1800}]){
    const polygon=base.map(point=>({x:point.x*scale+offset.x,y:point.y*scale+offset.y}));
    for(let edge=0;edge<polygon.length;edge++){
      const a=polygon[edge],b=polygon[(edge+1)%polygon.length],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy),mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2},out={x:dy/length,y:-dx/length};
      assert.equal(circlePolygonMetrics({x:mid.x+out.x*radius,y:mid.y+out.y*radius},radius,polygon).touching,true);
      assert.equal(circlePolygonMetrics({x:mid.x+out.x*(radius+.001),y:mid.y+out.y*(radius+.001)},radius,polygon).touching,false);
    }
  }
});

test("keeps tilt response stable across display refresh rates",()=>{
  const responseAfter=(fps,seconds)=>{let value=0;const dt=1000/fps;for(let i=0;i<Math.round(seconds*fps);i++)value+=(1-value)*smoothingAlpha(dt);return value;};
  const responses=[30,60,90,120].map(fps=>responseAfter(fps,.25));
  assert.ok(Math.max(...responses)-Math.min(...responses)<.002);
  assert.ok(Math.abs(smoothingAlpha(1000/60)-.32)<.002);
});

test("caps high-refresh render work near 60Hz without reducing standard displays",()=>{
  const renderedFrames=fps=>{let last=0,count=0;for(let frame=1;frame<=fps;frame++){const now=frame*1000/fps;if(renderFrameDue(last,now)){last=now;count++}}return count;};
  assert.ok(Math.abs(TARGET_RENDER_FRAME_MS-1000/60)<1e-12);
  assert.equal(renderedFrames(30),30);
  assert.equal(renderedFrames(60),60);
  for(const refreshRate of [90,120,144])assert.ok(renderedFrames(refreshRate)>=60&&renderedFrames(refreshRate)<=61,`${refreshRate}Hz should stay near 60 processed frames`);
});

test("wraps device angles around the 360-degree boundary",()=>{
  assert.equal(angleDelta(2,358),4);
  assert.equal(angleDelta(358,2),-4);
});

test("re-baselines a resumed sensor stream after a long sample gap",()=>{
  assert.equal(shouldResetSensorBaseline(false,0,100),true);
  assert.equal(shouldResetSensorBaseline(true,1000,2499),false);
  assert.equal(shouldResetSensorBaseline(true,1000,2501),true);
});

test("deduplicates the two browser screen-rotation events",()=>{
  assert.equal(SCREEN_ROTATION_DEBOUNCE_MS,250);
  assert.equal(shouldHandleScreenRotation(-Infinity,10),true);
  assert.equal(shouldHandleScreenRotation(1_000,1_249),false);
  assert.equal(shouldHandleScreenRotation(1_000,1_250),true);
});

test("enables automatic collision only for a live calibrated sensor",()=>{
  assert.equal(SENSOR_LIVE_GAP_MS,350);
  assert.equal(sensorSampleFresh(1_000,1_350),true);
  assert.equal(sensorSampleFresh(1_000,1_351),false);
  assert.equal(sensorSampleFresh(0,1),false);
  assert.equal(sensorCollisionReady(true,false,true,1_000,1_350),true);
  assert.equal(sensorCollisionReady(true,false,true,1_000,1_351),false);
  assert.equal(sensorCollisionReady(false,false,true,1_000,1_001),false);
  assert.equal(sensorCollisionReady(true,true,true,1_000,1_001),false);
  assert.equal(sensorCollisionReady(true,false,false,1_000,1_001),false);
  assert.equal(sensorCollisionReady(true,false,true,0,1),false);
});

test("requires a newly rendered light frame after sensor recovery",()=>{
  let presented=null;
  let frame=lightFrameState(presented,17,sensorCollisionReady(true,false,true,1_000,1_020));
  presented=frame.presentedFor;
  frame=lightFrameState(presented,17,sensorCollisionReady(true,false,true,1_020,1_040));
  assert.equal(frame.mayJudge,true);
  frame=lightFrameState(frame.presentedFor,17,sensorCollisionReady(true,false,true,1_020,1_371));
  assert.deepEqual(frame,{presentedFor:null,mayJudge:false});
  frame=lightFrameState(frame.presentedFor,17,sensorCollisionReady(true,false,true,1_380,1_390));
  assert.deepEqual(frame,{presentedFor:17,mayJudge:false});
});

test("shifts every object by the complete pause duration",()=>{
  assert.equal(timelineResumeShift(1_000,6_000),5_000);
  const activeBorn=3_500,queuedBorn=4_863,shift=timelineResumeShift(1_000,6_000);
  assert.equal(activeBorn+shift,8_500);
  assert.ok(Math.abs((queuedBorn+shift)-(activeBorn+shift)-(queuedBorn-activeBorn))<1e-12);
});

test("anchors resumed music to the media element instead of event order",()=>{
  assert.equal(musicEpochFromPlayback(12_000,3.25,99_000),8_750);
  assert.equal(musicEpochFromPlayback(12_000,NaN,9_250),9_250);
});

test("maps wrapped device orientation to stable vertical and horizontal tilt axes",()=>{
  const neutral=orientationTiltTarget(20,-10,20,-10);
  assert.equal(Math.abs(neutral.x),0);
  assert.equal(neutral.y,0);
  assert.equal(neutral.force,0);
  assert.ok(orientationTiltTarget(30,-10,20,-10).x<0);
  assert.ok(orientationTiltTarget(10,-10,20,-10).x>0);
  assert.ok(orientationTiltTarget(20,0,20,-10).y>0);
  assert.ok(orientationTiltTarget(20,-20,20,-10).y<0);
  const wrapped=orientationTiltTarget(2,2,358,358);
  assert.ok(wrapped.x<0&&wrapped.y>0);
  assert.ok(Math.abs(wrapped.force-Math.hypot(4,4))<1e-12);
});

test("keeps opposite sensor directions equal in magnitude",()=>{
  for(const degrees of [1,4,10,25,50,90]){
    const betaForward=orientationTiltTarget(20+degrees,-10,20,-10),betaBack=orientationTiltTarget(20-degrees,-10,20,-10);
    const gammaRight=orientationTiltTarget(20,-10+degrees,20,-10),gammaLeft=orientationTiltTarget(20,-10-degrees,20,-10);
    assert.ok(Math.abs(betaForward.x+betaBack.x)<1e-12);
    assert.ok(Math.abs(gammaRight.y+gammaLeft.y)<1e-12);
    assert.equal(betaForward.force,betaBack.force);
    assert.equal(gammaRight.force,gammaLeft.force);
  }
});

test("keeps the shared scene camera symmetric and bounded",()=>{
  assert.deepEqual(sceneAnglesForTilt(0,0),{x:0,y:0});
  for(const amount of [1,10,30,60,120]){
    const positive=sceneAnglesForTilt(amount,amount),negative=sceneAnglesForTilt(-amount,-amount);
    assert.equal(positive.x,-negative.x);
    assert.equal(positive.y,-negative.y);
    assert.ok(Math.abs(positive.x)<=15&&Math.abs(positive.y)<=17);
  }
  assert.deepEqual(sceneAnglesForTilt(1000,-1000),{x:15,y:-17});
});

test("keeps the visual ball axes aligned with the reversed collision faces",()=>{
  assert.deepEqual(ballOffsetForTilt(0,0),{x:0,y:-10});
  assert.ok(ballOffsetForTilt(-10,0).y>-10,"positive beta motion moves toward the bottom face for up");
  assert.ok(ballOffsetForTilt(10,0).y<-10,"negative beta motion moves toward the top face for down");
  assert.ok(ballOffsetForTilt(0,10).x>0,"positive gamma motion moves toward the right face for left");
  assert.ok(ballOffsetForTilt(0,-10).x<0,"negative gamma motion moves toward the left face for right");
  assert.deepEqual(ballOffsetForTilt(-100,100),{x:110,y:100});
});

test("matches collision radius to the visible ball outline",()=>{
  assert.equal(ballCollisionRadius(12,12),10);
  assert.equal(ballCollisionRadius(12,16),10);
  assert.equal(ballCollisionRadius(20,16),12);
});

test("projects the ball light symmetrically onto opposite cube faces",()=>{
  for(const z of [-2200,-300,-75,0,75,300,820])for(const ballX of [-110,-25,0,25,110])for(const ballY of [-120,-35,-10,15,100]){
    const up=faceLightPositionFor("up",z,ballX,ballY),down=faceLightPositionFor("down",z,ballX,ballY),left=faceLightPositionFor("left",z,ballX,ballY),right=faceLightPositionFor("right",z,ballX,ballY);
    assert.equal(up.left,down.left);
    assert.ok(Math.abs(up.top+down.top-100)<1e-12);
    assert.equal(left.top,right.top);
    assert.ok(Math.abs(left.left+right.left-100)<1e-12);
    for(const point of [up,down,left,right])assert.ok(point.left>=14&&point.left<=86&&point.top>=14&&point.top<=86);
  }
});

test("rotates diagonal face lights into the same local cube coordinates",()=>{
  const targets={"up-left":[-70,-80],"up-right":[70,-80],"down-left":[-70,60],"down-right":[70,60]};
  for(const z of [-2200,-300,0,300,820])for(const [direction,[ballX,ballY]] of Object.entries(targets)){
    const point=faceLightPositionFor(direction,z,ballX,ballY);
    assert.ok(Math.abs(point.left-50)<1e-12);
    assert.ok(point.top>=14&&point.top<=86);
  }
});

test("judges against the progress rendered with the collision DOM",()=>{
  assert.equal(renderedProgressFor(7,7,.81),.81);
  assert.equal(renderedProgressFor(7,8,.81),null);
});

test("keeps the preferred piecewise object depth path",()=>{
  assert.equal(EXIT_PROGRESS,1.22);
  assert.equal(objectZForProgress(0),-3000);
  assert.equal(objectZForProgress(-.22),-3660);
  assert.equal(objectZForProgress(.5),-1500);
  assert.equal(Math.abs(objectZForProgress(1)),0);
  assert.ok(Math.abs(objectZForProgress(1.08)-820*(.08/.22))<1e-9);
  assert.equal(objectZForProgress(EXIT_PROGRESS),820);
});

test("fans objects and their shadows outward without a path jump",()=>{
  assert.equal(pathSpreadForProgress(0),0);
  assert.equal(pathSpreadForProgress(.05),0);
  assert.ok(Math.abs(pathSpreadForProgress(.46)-.5)<1e-12);
  assert.equal(pathSpreadForProgress(.87),1);
  assert.equal(pathSpreadForProgress(EXIT_PROGRESS),1);
  let previous=pathSpreadForProgress(0);
  for(let step=1;step<=EXIT_PROGRESS*1000;step++){
    const current=pathSpreadForProgress(step/1000);
    assert.ok(current>=previous,"path spread must remain monotonic");
    assert.ok(current-previous<.002,"path spread must not jump between animation steps");
    previous=current;
  }
});

test("keeps a continuous but non-overlapping judgment stream across song sections",()=>{
  assert.equal(nextTileBorn(1_000,2_350),2_363);
  for(let elapsed=0;elapsed<=TRACK_GAMEPLAY_ENDS[0];elapsed+=1000){
    const activeDuration=tileDurationForSongTime(elapsed);
    const nextDuration=tileDurationForSongTime(elapsed+1000);
    const nextProgressAtActiveMiss=(1.22-.58)*activeDuration/nextDuration;
    assert.ok(nextProgressAtActiveMiss>0,"queued object must already be visible");
    assert.ok(nextProgressAtActiveMiss<=PROMOTION_MAX_PROGRESS,"normal promotion must not move the queued object backward");
    assert.ok(nextProgressAtActiveMiss<HIT_START,"queued object must not enter judgment before promotion");
  }
});

test("keeps the queued cube unlit at the active perfect beat on every track and level",()=>{
  const bpms=[150,150,134,118],offsets=[225,225,435,698];
  let closestMargin=Infinity;
  for(let pattern=0;pattern<TRACK_GAMEPLAY_ENDS.length;pattern++){
    const beatMs=60_000/bpms[pattern];
    for(let difficulty=1;difficulty<=4;difficulty++)for(let elapsed=0;elapsed<TRACK_GAMEPLAY_ENDS[pattern];elapsed+=100){
      const activeDuration=tileDurationForSongTime(elapsed,pattern);
      const activeBorn=beatAlignedBorn(elapsed,activeDuration,0,HIT_PEAK,beatMs,offsets[pattern]);
      const ratio=spawnRatioFor(difficulty,activeBorn,false,false,pattern);
      const proposedBorn=activeBorn+activeDuration*ratio;
      const nextDuration=tileDurationForSongTime(proposedBorn,pattern);
      const nextBorn=beatAlignedBorn(proposedBorn,nextDuration,0,HIT_PEAK,beatMs,offsets[pattern]);
      const queuedProgressAtPerfect=(activeBorn+activeDuration*HIT_PEAK-nextBorn)/nextDuration;
      const margin=HIT_START-queuedProgressAtPerfect;
      assert.ok(margin>0,`track ${pattern}, level ${difficulty}, ${elapsed}ms overlaps by ${-margin}`);
      closestMargin=Math.min(closestMargin,margin*nextDuration);
    }
  }
  assert.ok(closestMargin>25,"the densest chart still leaves roughly two 60 Hz frames before the queued light");
});

test("preserves the queued object's exact timeline when it becomes active",()=>{
  assert.ok(Math.abs(PROMOTION_MAX_PROGRESS-(HIT_START-.012))<1e-12);
  for(const duration of [1400,1750,2350]){
    const born=10_000;
    assert.equal(promotedTileBorn(born+.64*duration,born,duration),born,"normal promotion keeps the original timeline");
    for(const stalledProgress of [PROMOTION_MAX_PROGRESS+.001,.9,1.4,3]){
      const now=born+stalledProgress*duration,promoted=promotedTileBorn(now,born,duration),progress=(now-promoted)/duration;
      assert.ok(Math.abs(progress-stalledProgress)<1e-12);
      assert.equal(promoted,born,"promotion must never rewrite depth time");
      assert.ok(inputLockDuration(HIT_INPUT_LOCK_MS,now,promoted,duration)>=0);
    }
  }
  assert.equal(queuedProgressFor(EXIT_PROGRESS-.001,.9),.9);
  assert.equal(queuedProgressFor(EXIT_PROGRESS,.9),.9);
  assert.equal(queuedProgressFor(EXIT_PROGRESS+2,4),4);
  assert.equal(queuedProgressFor(EXIT_PROGRESS,.5),.5);
});

test("keeps a following wall on the same depth frame when it becomes active",()=>{
  assert.equal(WALL_PROMOTION_MAX_PROGRESS,WALL_CONTACT_START-.035);
  for(const duration of [1400,1750,1923]){
    const born=10_000,beatMs=60_000/118,now=born+duration*.78;
    const raw=(now-born)/duration;
    assert.ok(raw<WALL_PROMOTION_MAX_PROGRESS);
    assert.equal(queuedProgressFor(EXIT_PROGRESS,raw,WALL_PROMOTION_MAX_PROGRESS),raw,"queued wall is not frozen at the cube cap");
    assert.equal(promotedTileBorn(now,born,duration,WALL_PROMOTION_MAX_PROGRESS),born,"activation preserves the wall timeline");
    assert.ok(Math.abs((now-promotedTileBorn(now,born,duration,WALL_PROMOTION_MAX_PROGRESS))/duration-raw)<1e-12);
    assert.ok(beatMs/duration>.25,"successive wall targets remain visually separated");
  }
});

test("releases miss input lock before the queued tile lights at top speed",()=>{
  const duration=tileDurationForSongTime(TRACK_GAMEPLAY_ENDS[0]*5/15);
  const promotedProgress=EXIT_PROGRESS-.58;
  const nextBorn=.58*duration,missAt=EXIT_PROGRESS*duration;
  const progressWhenMissLockEnds=promotedProgress+inputLockDuration(MISS_INPUT_LOCK_MS,missAt,nextBorn,duration)/duration;
  assert.equal(duration,1400);
  assert.ok(progressWhenMissLockEnds<HIT_START);
  assert.ok(promotedProgress+HIT_INPUT_LOCK_MS/duration>HIT_START,"the old shared lock would hide valid early contact");
  assert.equal(inputLockDuration(MISS_INPUT_LOCK_MS,missAt+60,nextBorn,duration),36,"late rendered frames preserve a frame of margin");
  assert.equal(inputLockDuration(HIT_INPUT_LOCK_MS,0,null,null),HIT_INPUT_LOCK_MS);
});

test("keeps light presentation and input locks ordered across mobile frame rates",()=>{
  for(const fps of [30,60,90,120])for(let duration=1400;duration<=2350;duration+=50){
    const frameMs=1000/fps,nextBorn=nextTileBorn(0,duration);
    for(const phase of [0,.2,.4,.6,.8]){
      let rendered=0,presented=null,firstEligible=null;
      for(let now=phase*frameMs;now<=duration*HIT_END+frameMs*3;now+=frameMs){
        const inWindow=rendered>=HIT_START&&rendered<=HIT_END,state=lightFrameState(presented,9,inWindow);
        presented=state.presentedFor;
        if(state.mayJudge&&firstEligible===null)firstEligible=rendered;
        rendered=now/duration;
      }
      assert.ok(firstEligible!==null&&firstEligible>=HIT_START&&firstEligible<=HIT_END);
      assert.ok(firstEligible<=.767,"even 30 Hz retains most of the preferred hit window");
      for(const hitProgress of [HIT_START,HIT_PEAK,HIT_END]){
        const delayedNow=hitProgress*duration+frameMs,lock=inputLockDuration(HIT_INPUT_LOCK_MS,delayedNow,nextBorn,duration);
        assert.ok(delayedNow+lock<=nextBorn+HIT_START*duration-16+1e-9);
      }
    }
  }
});

test("selects each non-repeating next direction with equal probability slots",()=>{
  for(let last=0;last<4;last++){
    const choices=[0,1,2].map(slot=>nonRepeatingDirectionIndex((slot+.5)/3,last,4));
    assert.deepEqual(choices,[0,1,2,3].filter(index=>index!==last));
  }
  assert.deepEqual([0,1,2,3].map(slot=>nonRepeatingDirectionIndex((slot+.5)/4,-1,4)),[0,1,2,3]);
});
