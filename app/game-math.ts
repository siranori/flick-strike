export type Direction = "up"|"up-right"|"right"|"down-right"|"down"|"down-left"|"left"|"up-left";
export type WallSide = "up"|"down"|"left"|"right";
export type CornerDirection = "up-left"|"up-right"|"down-left"|"down-right";
export type Difficulty = 1|2|3|4;
// 0 balanced, 1 no-walls, 2 ring-focus, 3 wall-surge.
export type TrackPattern = 0|1|2|3;
export type Point = { x:number; y:number };
export const HIT_START=.72;
export const HIT_PEAK=.98;
export const HIT_END=1.08;
export const EXIT_PROGRESS=1.22;
export const HIT_INPUT_LOCK_MS=280;
export const MISS_INPUT_LOCK_MS=80;
export const SENSOR_LIVE_GAP_MS=350;
export const PROMOTION_MAX_PROGRESS=HIT_START-.012;
export const SCREEN_ROTATION_DEBOUNCE_MS=250;
export const TARGET_RENDER_FRAME_MS=1000/60;
export const WALL_CONTACT_START=.975;
export const WALL_CONTACT_END=1.025;
export const WALL_PROMOTION_MAX_PROGRESS=WALL_CONTACT_START-.035;
export function wallGlowAt(progress:number){const t=clamp((progress+.5)/(WALL_CONTACT_START+.5),0,1),smooth=t*t*(3-2*t);return .15+smooth*.85}
export const TUNNEL_DURATION_MS=2000;
export const TUNNEL_RING_COUNT=7;
export const TUNNEL_RING_INNER_RADIUS=32;
export const TUNNEL_CONTACT_DEPTH=90;
export const TUNNEL_PROMOTION_MAX_PROGRESS=.12;
export const TUNNEL_CLEAR_MIN_PASSES=4;
export const MUSIC_BPM=150;
export const MUSIC_BEAT_MS=60000/MUSIC_BPM;
export const MUSIC_BEAT_OFFSET_MS=225;
export const MUSIC_GAMEPLAY_END_MS=191_800;
export const STRONG_HIT_SPEED=.42;
export const MUSIC_HIGHLIGHT_RANGES=[
  [41_200,55_550,0],
  [55_550,68_300,1],
  [93_800,108_600,0],
  [129_200,150_100,1],
  [161_700,176_800,0],
] as const;
const TRACK_MUSIC_HIGHLIGHTS=[MUSIC_HIGHLIGHT_RANGES,[[36_000,65_600,1],[85_200,114_700,0]],[[48_900,76_400,0],[88_600,115_200,0]],[[46_400,81_200,0],[139_200,174_100,0],[235_000,269_800,0],[269_800,293_000,1]]] as const;
export const TRACK_GAMEPLAY_ENDS=[191_800,114_700,115_230,303_440] as const;
export const TRACK_SPEED_CURVES=[
  [.45,.75,.92,.72,.88,1,.76,.96,.6,.8,.95,.76,.9,1,.8,.98],
  [.68,.88,1,.82,.96,1,.86,1],
  [.55,.74,.88,.68,.84,.96,.74,.92],
  [.45,.72,.9,.68,.86,.98,.72,.94,.58,.78,.93,.72,.9,1,.76,.97,.68,.84,.96,.78,.93,1,.82,1],
] as const;
export const CHART_TIER_PATTERN=[1,3,2,4] as const;
export const MAX_HP=100;
export const START_HP=70;
export const STRONG_HIT_SCORE_BONUS=10;

export function clamp(value:number,min:number,max:number){return Math.min(max,Math.max(min,value));}
export function angleDelta(value:number,base:number){return((value-base+540)%360)-180;}
export function softLimit(value:number,limit:number){return Math.tanh(value/limit)*limit;}
export function smoothingAlpha(deltaMs:number){return 1-Math.exp(-clamp(deltaMs,0,40)/43);}
export function renderFrameDue(lastFrameAt:number,now:number){return lastFrameAt<=0||Math.floor((now+1e-6)/TARGET_RENDER_FRAME_MS)!==Math.floor((lastFrameAt+1e-6)/TARGET_RENDER_FRAME_MS);}
export function shouldResetSensorBaseline(hasBase:boolean,lastSampleAt:number,now:number){return!hasBase||lastSampleAt<=0||now-lastSampleAt>1500;}
export function sensorSampleFresh(lastSampleAt:number,now:number){return lastSampleAt>0&&now-lastSampleAt<=SENSOR_LIVE_GAP_MS;}
export function shouldHandleScreenRotation(lastHandledAt:number,now:number){return now-lastHandledAt>=SCREEN_ROTATION_DEBOUNCE_MS;}
export function orientationTiltTarget(beta:number,gamma:number,baseBeta:number,baseGamma:number){const betaDelta=angleDelta(beta,baseBeta),gammaDelta=angleDelta(gamma,baseGamma);return{x:softLimit(-betaDelta*.95,58),y:softLimit(gammaDelta*1.25,68),force:Math.hypot(betaDelta,gammaDelta)};}
export function sceneAnglesForTilt(tiltX:number,tiltY:number){return{x:clamp(tiltX*.28,-15,15),y:clamp(tiltY*.25,-17,17)};}
export function ballOffsetForTilt(tiltX:number,tiltY:number){return{x:clamp(tiltY*7.2,-110,110),y:clamp(-tiltX*7.2,-110,110)-10};}
export function ballCollisionRadius(width:number,height:number){return Math.min(width,height)/2+4;}
export function sensorCollisionReady(attached:boolean,stale:boolean,hasBase:boolean,lastSampleAt:number,now:number){return attached&&!stale&&hasBase&&sensorSampleFresh(lastSampleAt,now);}
export function timelineResumeShift(pausedAt:number,now:number){return Math.max(0,now-pausedAt);}
export function musicEpochFromPlayback(now:number,currentTimeSeconds:number,fallbackEpoch:number){return Number.isFinite(currentTimeSeconds)?now-currentTimeSeconds*1000:fallbackEpoch;}
export function beatAlignedBorn(proposedBorn:number,duration:number,musicEpoch:number,targetProgress=HIT_PEAK,beatMs=MUSIC_BEAT_MS,beatOffsetMs=MUSIC_BEAT_OFFSET_MS){const proposedTarget=proposedBorn+duration*targetProgress,beatIndex=Math.ceil((proposedTarget-musicEpoch-beatOffsetMs)/beatMs-1e-9);return musicEpoch+beatOffsetMs+Math.max(0,beatIndex)*beatMs-duration*targetProgress;}
export function musicPulseAt(now:number,musicEpoch:number,beatMs=MUSIC_BEAT_MS,beatOffsetMs=MUSIC_BEAT_OFFSET_MS){const elapsed=now-musicEpoch-beatOffsetMs;if(elapsed<0)return{pulse:0,downbeat:0,accent:0};const beatIndex=Math.floor(elapsed/beatMs),phase=(elapsed-beatIndex*beatMs)/beatMs,envelope=Math.pow(Math.max(0,1-phase/.72),3);return{pulse:envelope,downbeat:beatIndex%4===0?envelope:0,accent:beatIndex%3};}
export function musicHighlightAt(elapsedMs:number,pattern:TrackPattern=0):"chorus"|"drop"|null{const range=(TRACK_MUSIC_HIGHLIGHTS[pattern] as readonly (readonly [number,number,0|1])[]).find(item=>elapsedMs>=item[0]&&elapsedMs<item[1]);return range?(range[2]?"drop":"chorus"):null;}
export function hitRecoveryForSpeed(speed:number){return speed>=STRONG_HIT_SPEED?6:3;}
export function formatGameTime(seconds:number){const safe=Math.max(0,Math.ceil(Number.isFinite(seconds)?seconds:0)),minutes=Math.floor(safe/60),rest=safe%60;return`${String(minutes).padStart(2,"0")}:${String(rest).padStart(2,"0")}`;}
export function comboMultiplier(combo:number){return Math.min(8,Math.max(1,Math.floor(combo)));}
export function comboScore(basePoints:number,combo:number){return Math.round(basePoints*comboMultiplier(combo));}
export function hitBaseScore(basePoints:number,strong:boolean){return basePoints+(strong?STRONG_HIT_SCORE_BONUS:0);}
export function judgmentLabel(basePoints:number){return basePoints>=100?"PERFECT":basePoints>=70?"GREAT":"GOOD";}
export function hpAfterChange(hp:number,change:number){return clamp(hp+change,0,MAX_HP);}
export function renderedProgressFor(tileId:number,renderedTileId:number|null,progress:number){return renderedTileId===tileId?progress:null;}
export function pathSpreadForProgress(value:number){const t=clamp((value-.05)/.82,0,1);return t*t*(3-2*t);}
export function objectZForProgress(value:number){const depth=clamp(value,-.22,1),exiting=clamp((value-1)/(EXIT_PROGRESS-1),0,1);return value<=1?-3000*(1-depth):820*exiting;}
export function wallZForProgress(value:number){const depth=clamp(value,-.22,1),exiting=clamp((value-1)/(EXIT_PROGRESS-1),0,1);return value<=1?-3400*(1-depth):820*exiting;}
export function tunnelTravelDistanceForCubeDuration(cubeDuration:number){return 2200*TUNNEL_DURATION_MS/cubeDuration;}
export function tunnelRingZForProgress(value:number,index:number,travelDistance=2200){const depthRatio=.5+.42*index/(TUNNEL_RING_COUNT-1);return-travelDistance*depthRatio+value*travelDistance;}
export function tunnelRingAtContact(value:number,travelDistance=2200){for(let index=0;index<TUNNEL_RING_COUNT;index++)if(Math.abs(tunnelRingZForProgress(value,index,travelDistance))<=TUNNEL_CONTACT_DEPTH)return true;return false;}
export function tunnelBallClear(ballX:number,ballY:number,ballRadius:number,ringX=0,ringY=0){return Math.hypot(ballX-ringX,ballY-ringY)+ballRadius<=TUNNEL_RING_INNER_RADIUS;}
export function tunnelClearedForPasses(passes:number){return passes>=TUNNEL_CLEAR_MIN_PASSES;}
export function tunnelDamageForPasses(passes:number){return 8+(TUNNEL_RING_COUNT-clamp(Math.round(passes),0,TUNNEL_RING_COUNT))*4;}
export function tunnelScoreForPasses(passes:number){const count=clamp(Math.round(passes),0,TUNNEL_RING_COUNT);return count<4?0:count===4?40:count===5?70:count===6?100:110;}
export function ringGridPoint(index:number){const safe=clamp(Math.round(index),0,8);return{x:(safe%3-1)*68,y:(Math.floor(safe/3)-1)*68};}
export function ringPointAt(start:number,end:number,index:number){const from=ringGridPoint(start),to=ringGridPoint(end),t=clamp(index/(TUNNEL_RING_COUNT-1),0,1);return{x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t};}
export function directionVector(direction:Direction):Point{const diagonal=Math.SQRT1_2;return direction==="up"?{x:0,y:-1}:direction==="up-right"?{x:diagonal,y:-diagonal}:direction==="right"?{x:1,y:0}:direction==="down-right"?{x:diagonal,y:diagonal}:direction==="down"?{x:0,y:1}:direction==="down-left"?{x:-diagonal,y:diagonal}:direction==="left"?{x:-1,y:0}:{x:-diagonal,y:-diagonal};}
export function cubeRollForDirection(direction:Direction){return direction==="up-left"||direction==="down-right"?-45:direction==="up-right"||direction==="down-left"?45:0;}
export function collisionAxisDirection(direction:Direction):"up"|"down"|"left"|"right"{return direction==="up"||direction==="up-left"||direction==="up-right"?"up":direction==="down"||direction==="down-left"||direction==="down-right"?"down":direction;}
export function faceLightPositionFor(direction:Direction,z:number,ballX:number,ballY:number){const roll=-cubeRollForDirection(direction)*Math.PI/180,centeredY=ballY+10,localBallX=ballX*Math.cos(roll)-centeredY*Math.sin(roll),localBallY=ballX*Math.sin(roll)+centeredY*Math.cos(roll),axis=collisionAxisDirection(direction),depthAcross=clamp(z/300,-1,1)*36,spotBallX=50+clamp(localBallX/110,-1,1)*36,spotBallY=50+clamp(localBallY/110,-1,1)*36;return{left:axis==="up"||axis==="down"?spotBallX:axis==="right"?50-depthAcross:50+depthAcross,top:axis==="left"||axis==="right"?spotBallY:axis==="up"?50+depthAcross:50-depthAcross};}
export function songDifficultyAt(elapsedMs:number,pattern:TrackPattern=0){const curve=TRACK_SPEED_CURVES[pattern],travel=clamp(elapsedMs/TRACK_GAMEPLAY_ENDS[pattern],0,1)*(curve.length-1),index=Math.floor(travel),t=travel-index,ease=t*t*(3-2*t),current=curve[index],next=curve[Math.min(index+1,curve.length-1)];return current+(next-current)*ease;}
export function musicGameplayEnded(currentTimeSeconds:number,endMs=MUSIC_GAMEPLAY_END_MS){return Number.isFinite(currentTimeSeconds)&&currentTimeSeconds*1000>=endMs;}
export function judgmentFitsSong(bornMs:number,duration:number,targetProgress:number,endMs:number){return Number.isFinite(bornMs)&&Number.isFinite(duration)&&Number.isFinite(targetProgress)&&bornMs+duration*targetProgress<=endMs;}
export function tileDurationForSongTime(elapsedMs:number,pattern:TrackPattern=0){return Math.round(2350-songDifficultyAt(elapsedMs,pattern)*950);}
export function nextTileBorn(born:number,duration:number){return born+duration*.58;}
export function sequencedTileBorn(born:number,duration:number,activeIsTunnel:boolean,nextIsTunnel:boolean){return born+duration*(activeIsTunnel?.55:nextIsTunnel?.82:.58);}
export function spawnRatioFor(difficulty:Difficulty,songElapsedMs:number,activeIsTunnel:boolean,nextIsTunnel:boolean,pattern:TrackPattern=0){if(nextIsTunnel)return[0,.88,.82,.8,.78][difficulty];if(activeIsTunnel)return[0,.62,.55,.54,.52][difficulty];const intensity=songDifficultyAt(songElapsedMs,pattern),easy=.72-intensity*.06;return difficulty===1?easy:difficulty===2?.62-intensity*.08:difficulty===3?.45-intensity*.09:.36-intensity*.08;}
export function chartTierForStep(step:number):Difficulty{return CHART_TIER_PATTERN[((Math.max(0,Math.floor(step))%CHART_TIER_PATTERN.length)+CHART_TIER_PATTERN.length)%CHART_TIER_PATTERN.length] as Difficulty;}
export function chartStepEnabled(step:number,difficulty:Difficulty){return chartTierForStep(step)<=difficulty;}
export function chartStepAtOrAfter(step:number,difficulty:Difficulty){let candidate=Math.max(0,Math.ceil(step));while(!chartStepEnabled(candidate,difficulty))candidate+=1;return candidate;}
export function nextChartStep(step:number,difficulty:Difficulty){return chartStepAtOrAfter(Math.floor(step)+1,difficulty);}
export function chartTargetElapsedMs(step:number,beatMs:number,beatOffsetMs:number){return beatOffsetMs+Math.max(0,Math.floor(step))*beatMs;}
export function chartRandomIndex(step:number,salt:number,count:number){if(count<=1)return 0;let value=(Math.floor(step)+1)*0x45d9f3b+(Math.floor(salt)+1)*0x27d4eb2d;value=((value^(value>>>16))*0x45d9f3b)|0;value^=value>>>16;return(Math.abs(value)>>>0)%count;}
const CHART_DIRECTIONS:Direction[]=["up","up-right","right","down-right","down","down-left","left","up-left"];
export function chartSliceDirectionForStep(step:number,pattern:TrackPattern,difficulty:Difficulty,beatMs:number,beatOffsetMs:number){let previous:Direction|null=null;for(let candidate=0;candidate<=step;candidate++){if(!chartStepEnabled(candidate,difficulty)||chartKindForStep(candidate,pattern,beatOffsetMs+candidate*beatMs)!=="slice")continue;const cardinal=candidate%4<1,index=chartRandomIndex(candidate,pattern*47+19,cardinal?4:8)*(cardinal?2:1),direction=CHART_DIRECTIONS[index];previous=direction===previous?CHART_DIRECTIONS[(index+(cardinal?2:1))%8]:direction}return previous??"up";}
export function chartKindForStep(step:number,pattern:TrackPattern,elapsedMs:number):"slice"|"wall"|"tunnel"{
  const tier=chartTierForStep(step),group=Math.floor(Math.max(0,step)/4)+1,intensity=songDifficultyAt(elapsedMs,pattern);
  if(pattern===2){if(tier===1&&group%6===0||tier===2&&group%6===3||tier===3&&group%5===0&&intensity>.4||tier===4&&group%4===2&&intensity>.25)return"tunnel";}
  else if(tier===1&&group%10===0||tier===3&&group%15===0&&intensity>.4||tier===4&&group%13===0&&intensity>.25)return"tunnel";
  if(pattern===1)return"slice";
  if(pattern===3){if(tier===1&&group%3===0||tier===2&&group%3===2||tier===3&&group%5===0&&intensity>.5||tier===4&&group%4===3&&intensity>.25)return"wall";return"slice";}
  if(tier===1&&group%4===0||tier===3&&group%7===0&&intensity>.5||tier===4&&group%6===0&&intensity>.25)return"wall";
  return"slice";
}
export function promotedTileBorn(_now:number,born:number,_duration:number,_maxProgress?:number){void _duration;void _maxProgress;return born;}
export function queuedProgressFor(_activeProgress:number,queuedProgress:number,_maxProgress?:number){void _maxProgress;return queuedProgress;}
export function tunnelPreviewState(progress:number){return{progress,opacity:progress<0?clamp((progress+.5)/.5,.08,1):1,visible:progress>=-.5};}
export function inputLockDuration(preferredMs:number,now:number,nextBorn:number|null,nextDuration:number|null){if(nextBorn===null||nextDuration===null)return preferredMs;return Math.min(preferredMs,Math.max(0,nextBorn+HIT_START*nextDuration-now-16));}
export function nonRepeatingDirectionIndex(randomValue:number,lastIndex:number,count:number){const choices=lastIndex<0?count:count-1;let index=Math.min(choices-1,Math.floor(randomValue*choices));if(lastIndex>=0&&index>=lastIndex)index+=1;return index;}
export function faceLightAt(value:number){if(value<HIT_START||value>HIT_END)return 0;if(value<=HIT_PEAK)return .12+.88*Math.pow(clamp((value-HIT_START)/(HIT_PEAK-HIT_START),0,1),.8);return Math.pow(1-clamp((value-HIT_PEAK)/(HIT_END-HIT_PEAK),0,1),.8);}
export function cubeGlowAt(value:number){if(value<HIT_START||value>HIT_END)return 0;const distance=value<=HIT_PEAK?(HIT_PEAK-value)/(HIT_PEAK-HIT_START):(value-HIT_PEAK)/(HIT_END-HIT_PEAK);return .04+.96*Math.pow(1-clamp(distance,0,1),1.65);}
export function lightFrameState(presentedFor:number|null,tileId:number,inHitWindow:boolean){return{presentedFor:inHitWindow?tileId:null,mayJudge:inHitWindow&&presentedFor===tileId};}
export function vectorDirection(x:number,y:number):Direction{const ax=Math.abs(x),ay=Math.abs(y),cardinalRatio=1+Math.SQRT2;if(ax>ay*cardinalRatio)return x>=0?"left":"right";if(ay>ax*cardinalRatio)return y>=0?"up":"down";return y>=0?(x>=0?"up-left":"up-right"):(x>=0?"down-left":"down-right");}
export function collisionFaceSelector(direction:Direction){const axis=collisionAxisDirection(direction);return axis==="up"?".cube-bottom":axis==="down"?".cube-top":axis==="left"?".cube-right":".cube-left";}
export function wallGeometryFor(side:WallSide){return side==="left"?{x:-115,y:0,width:230,height:460}:side==="right"?{x:115,y:0,width:230,height:460}:side==="up"?{x:0,y:-115,width:460,height:230}:{x:0,y:115,width:460,height:230};}
export function wallVerticesFor(side:WallSide):Point[]{return side==="up"?[{x:50,y:0},{x:100,y:100},{x:0,y:100}]:side==="down"?[{x:0,y:0},{x:100,y:0},{x:50,y:100}]:side==="left"?[{x:0,y:50},{x:100,y:0},{x:100,y:100}]:[{x:0,y:0},{x:100,y:50},{x:0,y:100}];}
export function wallCutoutVerticesFor(gap:CornerDirection):Point[]{const top={x:50,y:0},right={x:100,y:50},bottom={x:50,y:100},left={x:0,y:50},center={x:50,y:50};return gap==="up-left"?[top,right,bottom,left,center]:gap==="up-right"?[right,bottom,left,top,center]:gap==="down-right"?[bottom,left,top,right,center]:[left,top,right,bottom,center];}
export function wallEscapeDirection(side:WallSide):WallSide{return side==="up"?"down":side==="down"?"up":side==="left"?"right":"left";}
export function shouldSpawnWall(tileNumber:number){return tileNumber>=4&&tileNumber%4===0;}
export function shouldSpawnTunnel(tileNumber:number){return tileNumber>=8&&tileNumber%10===0;}
export function shouldSpawnTunnelFor(tileNumber:number,difficulty:Difficulty,songElapsedMs=0,pattern:TrackPattern=0){if(shouldSpawnTunnel(tileNumber))return true;const intensity=songDifficultyAt(songElapsedMs,pattern);return difficulty>=3&&tileNumber>=15&&tileNumber%15===0&&intensity>.4||difficulty===4&&tileNumber>=13&&tileNumber%13===0&&intensity>.25;}
export function shouldSpawnWallFor(tileNumber:number,difficulty:Difficulty,songElapsedMs=0,pattern:TrackPattern=0){if(shouldSpawnWall(tileNumber))return true;const intensity=songDifficultyAt(songElapsedMs,pattern);return difficulty>=3&&tileNumber>=7&&tileNumber%7===0&&intensity>.5||difficulty===4&&tileNumber>=6&&tileNumber%6===0&&intensity>.25;}
export function shouldSpawnTunnelForTrack(tileNumber:number,difficulty:Difficulty,songElapsedMs:number,pattern:TrackPattern){return pattern===2?tileNumber>5&&tileNumber%6===0:shouldSpawnTunnelFor(tileNumber,difficulty,songElapsedMs,pattern);}
export function shouldSpawnWallForTrack(tileNumber:number,difficulty:Difficulty,songElapsedMs:number,pattern:TrackPattern){if(pattern===1)return false;if(pattern===3&&tileNumber>=6&&tileNumber%3===0)return true;return shouldSpawnWallFor(tileNumber,difficulty,songElapsedMs,pattern);}

export function pointInPolygon(point:Point,polygon:Point[]){let inside=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const a=polygon[i],b=polygon[j];if((a.y>point.y)!==(b.y>point.y)&&point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x)inside=!inside}return inside;}
export function pointSegmentDistance(point:Point,a:Point,b:Point){const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;if(length===0)return Math.hypot(point.x-a.x,point.y-a.y);const t=clamp(((point.x-a.x)*dx+(point.y-a.y)*dy)/length,0,1);return Math.hypot(point.x-(a.x+t*dx),point.y-(a.y+t*dy));}
export function circlePolygonMetrics(center:Point,radius:number,polygon:Point[]){let distance=pointInPolygon(center,polygon)?0:Infinity,scale=Math.max(1,Math.abs(center.x),Math.abs(center.y),Math.abs(radius));for(let i=0;i<polygon.length;i++){const point=polygon[i];scale=Math.max(scale,Math.abs(point.x),Math.abs(point.y));distance=Math.min(distance,pointSegmentDistance(center,point,polygon[(i+1)%polygon.length]))}const numericEpsilon=Number.EPSILON*scale*16;return{touching:distance<=radius+numericEpsilon,proximity:1-clamp((distance-radius)/28,0,1)};}
function segmentsCross(a:Point,b:Point,c:Point,d:Point){const cross=(p:Point,q:Point,r:Point)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);return cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0}
export function sweptCirclePolygonTouching(start:Point,end:Point,radius:number,polygon:Point[]){if(pointInPolygon(start,polygon)||pointInPolygon(end,polygon))return true;for(let i=0;i<polygon.length;i++){const a=polygon[i],b=polygon[(i+1)%polygon.length];if(segmentsCross(start,end,a,b)||Math.min(pointSegmentDistance(start,a,b),pointSegmentDistance(end,a,b),pointSegmentDistance(a,start,end),pointSegmentDistance(b,start,end))<=radius)return true}return false}
