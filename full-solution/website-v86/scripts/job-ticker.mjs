// Local driver for background jobs (2026-11-12). The work itself runs inside the app's worker (`scheduled` in
// worker/index.ts, which claims jobs with leases); this process only knocks on the dev server's loopback trigger
// endpoint every few seconds, the way the platform's cron would. Several tickers may run at once: leases keep each job
// with one worker. It talks to 127.0.0.1 only and reads no data.
// Usage: node scripts/job-ticker.mjs [--port 5180] [--every 2000] [--workers 1] [--once]
const arg=(name,fallback)=>{const i=process.argv.indexOf('--'+name);return i>0?process.argv[i+1]:fallback;};
const port=Number(arg('port',process.env.POSSIBLE_SELVES_PORT??'5180'));
const every=Math.max(500,Number(arg('every','2000')));
const workers=Math.min(8,Math.max(1,Number(arg('workers','1'))));
const once=process.argv.includes('--once');
const url=`http://127.0.0.1:${port}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent('* * * * *')}`;
let stop=false;process.on('SIGINT',()=>{stop=true;});process.on('SIGTERM',()=>{stop=true;});
let ticks=0,errors=0,lastReport=Date.now();
async function loop(n){
 while(!stop){
  const t=Date.now();
  // as long as the longest slice may run (a media slice: one call and its repair, or a transcription — 8 minutes)
  try{const r=await fetch(url,{signal:AbortSignal.timeout(600_000)});await r.text();if(!r.ok)errors++;}catch{errors++;}
  ticks++;
  if(Date.now()-lastReport>60_000){lastReport=Date.now();console.log(`[job-ticker] ${new Date().toISOString()} ticks=${ticks} errors=${errors}`);}
  if(once)return;
  await new Promise(r=>setTimeout(r,Math.max(0,every-(Date.now()-t))+n*37));
 }
}
console.log(`[job-ticker] 127.0.0.1:${port} every ${every} ms, ${workers} worker(s)`);
await Promise.all(Array.from({length:workers},(_,i)=>loop(i)));
