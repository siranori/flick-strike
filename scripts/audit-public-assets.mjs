import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";

const origin=(process.argv[2]??"https://flick-slice-rhythm.every.chatgpt.site/").replace(/\/+$/,"");
const publicRoot=fileURLToPath(new URL("../public/",import.meta.url));
const assets=[
  "flick-strike.mp3","neon-collision.mp3","moonstep.mp3","chasing-the-signal.mp3",
  "strike-hit-woom-max.mp3","ring-pass-max.mp3","dodge-clear-v2.mp3",
  "song-cover-flick-strike.jpg","og-strike.png","flick-strike-demo.mp4",
  "favicon.svg","favicon.ico","apple-touch-icon.png","apple-touch-icon-precomposed.png","icon-192.png","icon-512.png",
];
const sha256=value=>createHash("sha256").update(value).digest("hex");
const auditId=Date.now();

const page=await fetch(`${origin}/?asset-audit=${auditId}`);
assert.equal(page.status,200,"the public game requires authentication or is unavailable");
const hosted=origin.startsWith("https://");
if(hosted){
  const permissions=page.headers.get("permissions-policy")??"";
  assert.match(permissions,/accelerometer=\(self\)/);
  assert.match(permissions,/gyroscope=\(self\)/);
  assert.match(permissions,/camera=\(\)/);
  assert.match(permissions,/microphone=\(\)/);
  assert.match(permissions,/geolocation=\(\)/);
  assert.equal(page.headers.get("x-content-type-options"),"nosniff");
  assert.equal(page.headers.get("referrer-policy"),"strict-origin-when-cross-origin");
}
const html=await page.text();
assert.match(html,/FLICK\/STRIKE/);
assert.doesNotMatch(html,/(?:sign in|log in|로그인)/i,"the public game returned an authentication page");
const [robotsResponse,sitemapResponse]=await Promise.all([fetch(`${origin}/robots.txt`),fetch(`${origin}/sitemap.xml`)]);
assert.equal(robotsResponse.status,200,"robots.txt is unavailable");
assert.equal(sitemapResponse.status,200,"sitemap.xml is unavailable");
const [robots,sitemap]=await Promise.all([robotsResponse.text(),sitemapResponse.text()]);
assert.match(robots,/Allow: \/\s/);
assert.match(robots,/Sitemap: https:\/\/flick-slice-rhythm\.every\.chatgpt\.site\/sitemap\.xml/);
assert.match(sitemap,/https:\/\/flick-slice-rhythm\.every\.chatgpt\.site\//);

const results=[];
for(const name of assets){
  const [local,response]=await Promise.all([readFile(`${publicRoot}${name}`),fetch(`${origin}/${name}?asset-audit=${auditId}`)]);
  assert.equal(response.status,200,`${name} returned HTTP ${response.status}`);
  const remote=Buffer.from(await response.arrayBuffer());
  const localHash=sha256(local),remoteHash=sha256(remote);
  assert.equal(remoteHash,localHash,`${name} differs from the deployed source`);
  results.push({name,bytes:remote.byteLength,sha256:remoteHash.slice(0,12)});
}

console.log(JSON.stringify({publicAccess:"anonymous",headers:hosted?"hardened":"local",discovery:{robots:true,sitemap:true},assets:results,totalMB:Math.round(results.reduce((sum,item)=>sum+item.bytes,0)/10_000)/100}));
