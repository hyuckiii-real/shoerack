// Exercise the packaged worker and runtime in Chrome without user photos.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root=path.resolve('dist');
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.css':'text/css','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  try{
    const body=await readFile(file);
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(body);
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
  const page=await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const result=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const canvas=document.createElement('canvas');
    canvas.width=320;canvas.height=200;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#eee';ctx.fillRect(0,0,320,200);
    ctx.fillStyle='#333';ctx.font='bold 42px sans-serif';ctx.fillText('Brooks',50,110);
    const worker=new Worker('./vision-worker.js',{type:'module'});
    const timer=setTimeout(()=>{worker.terminate();reject(new Error('Vision smoke test timed out'));},360000);
    worker.onerror=e=>{clearTimeout(timer);worker.terminate();reject(new Error(e.message||'Worker failed'));};
    worker.onmessage=({data})=>{
      if(data.type==='status')return;
      clearTimeout(timer);worker.terminate();
      if(data.type==='error')reject(new Error(data.stage+': '+data.message));
      else if(data.type==='result')resolve(data);
      else reject(new Error('Unexpected worker response'));
    };
    worker.postMessage({image:canvas.toDataURL('image/png'),brands:['Nike','adidas','Brooks','ASICS'],localRuntime:true});
  }));
  if(!result.candidates?.length)throw new Error('No brand candidates returned');
  process.stdout.write('Packaged vision worker returned candidates.\n');
}finally{
  await browser?.close();
  server.close();
}
