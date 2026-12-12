import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const frames=process.argv[2]??"/tmp/flick-strike-demo-frames";
const output=process.argv[3]??"/tmp/flick-strike-demo.mp4";
const data=JSON.parse(await readFile(`${frames}/events.json`,"utf8"));
const trimFrames=5,fps=15,trimSeconds=trimFrames/fps;
const inputs=["-framerate",String(fps),"-start_number",String(trimFrames),"-i",`${frames}/frame-%05d.jpg`,"-i","public/flick-strike.mp3"];
const filters=[];
filters.push(`[0:v]scale=in_range=full:out_range=tv,format=yuv420p[v]`);
const musicStart=Math.max(0,data.musicStartAt-trimSeconds),musicStop=data.musicStopAt??data.durationSeconds;
const musicDuration=Math.max(.5,musicStop-data.musicStartAt);
filters.push(`[1:a]atrim=0:${musicDuration.toFixed(3)},afade=t=out:st=${Math.max(0,musicDuration-.45).toFixed(3)}:d=0.45,adelay=${Math.round(musicStart*1000)}:all=1,volume=0.72[track]`);
const labels=["[track]"];
for(const [index,event] of data.events.entries()){
  const path=event.kind==="hit"?"public/strike-hit-woom-max.mp3":event.kind==="ring"?"public/ring-pass-max.mp3":"public/dodge-clear-v2.mp3";
  inputs.push("-i",path);
  const label=`e${index}`,delay=Math.max(0,Math.round((event.at-trimSeconds)*1000));
  filters.push(`[${index+2}:a]adelay=${delay}:all=1,volume=${event.kind==="dodge"?.82:1.08}[${label}]`);
  labels.push(`[${label}]`);
}
filters.push(`${labels.join("")}amix=inputs=${labels.length}:normalize=0:dropout_transition=0,volume=0.72,alimiter=limit=0.82:level=false,apad[a]`);
const duration=Math.max(.5,data.durationSeconds-trimSeconds);
const args=["-y","-hide_banner","-loglevel","error",...inputs,"-filter_complex",filters.join(";"),"-map","[v]","-map","[a]","-t",duration.toFixed(3),"-c:v","libx264","-preset","medium","-crf","19","-pix_fmt","yuv420p","-color_range","tv","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-movflags","+faststart","-c:a","aac","-b:a","192k",output];
const result=spawnSync("ffmpeg",args,{stdio:"inherit"});
if(result.status!==0)process.exit(result.status??1);
console.log(JSON.stringify({output,duration,events:data.events.length,musicStart,musicStop}));
