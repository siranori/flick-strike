import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const clientRoot=fileURLToPath(new URL("../dist/client/_next/static/",import.meta.url));
const socialCard=fileURLToPath(new URL("../dist/client/og-strike.png",import.meta.url));
const prerenderManifest=fileURLToPath(new URL("../dist/server/vinext-prerender.json",import.meta.url));

async function filesBelow(directory){
  const entries=await readdir(directory,{withFileTypes:true});
  const nested=await Promise.all(entries.map(entry=>{
    const path=join(directory,entry.name);
    return entry.isDirectory()?filesBelow(path):Promise.resolve([path]);
  }));
  return nested.flat();
}

test("keeps the mobile client inside its performance budget",async()=>{
  const files=await filesBelow(clientRoot);
  const javascript=files.filter(file=>extname(file)===".js");
  const styles=files.filter(file=>extname(file)===".css");
  const fonts=files.filter(file=>extname(file)===".woff2");
  const pageChunks=javascript.filter(file=>/^page-.*\.js$/.test(basename(file)));
  const sizes=async paths=>(await Promise.all(paths.map(path=>stat(path)))).reduce((total,item)=>total+item.size,0);
  const [totalJs,totalCss,pageJs]=await Promise.all([sizes(javascript),sizes(styles),sizes(pageChunks)]);
  assert.ok(pageChunks.length>0,"built game page chunk was not found");
  assert.ok(pageJs<61*1024,`game page JavaScript grew to ${pageJs} bytes`);
  assert.ok(totalCss<44_000,`game CSS grew to ${totalCss} bytes`);
  assert.ok(totalJs<450_000,`initial client JavaScript grew to ${totalJs} bytes`);
  assert.equal(fonts.length,0,"unused webfont files were emitted");
});

test("keeps the social preview lightweight",async()=>{
  const card=await stat(socialCard);
  assert.ok(card.size<2_500_000,`social preview grew to ${card.size} bytes`);
});

test("pre-renders the public game shell for fast first entry",async()=>{
  const manifest=JSON.parse(await readFile(prerenderManifest,"utf8"));
  assert.ok(manifest.routes?.some(route=>route.route==="/"&&route.status==="rendered"),"public game route was not pre-rendered");
});
