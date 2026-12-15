import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, copyFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Package only the browser bundle and matching WASM files. The model weights
// remain optional downloads on the device.
const npm=process.env.npm_execpath;
if(!npm)throw new Error('Run the Android build through npm.');
const temp=await mkdtemp(path.join(tmpdir(),'shoerack-vision-'));
const target=path.resolve('dist/vision-runtime');
try{
  async function unpack(spec,dir){
    const folder=path.join(temp,dir);
    await mkdir(folder,{recursive:true});
    const archive=execFileSync(process.execPath,[npm,'pack',spec,'--silent','--pack-destination',folder],{encoding:'utf8'}).trim().split(/\r?\n/).at(-1);
    execFileSync('tar',['-xzf',path.join(folder,archive),'-C',folder]);
    return path.join(folder,'package');
  }
  const transformers=await unpack('@huggingface/transformers@3.8.1','transformers');
  const ort=await unpack('onnxruntime-web@1.22.0-dev.20250409-89f8206ba4','ort');
  await mkdir(target,{recursive:true});
  await copyFile(path.join(transformers,'dist','transformers.min.js'),path.join(target,'transformers.min.js'));
  await copyFile(path.join(transformers,'LICENSE'),path.join(target,'TRANSFORMERS-LICENSE'));
  for(const file of await readdir(path.join(ort,'dist'))){
    if(/^ort-wasm.*\.(mjs|wasm)$/.test(file)){
      await copyFile(path.join(ort,'dist',file),path.join(target,file));
    }
  }
  await copyFile('licenses/onnxruntime.txt',path.join(target,'ORT-LICENSE'));
  if(!(await readdir(target)).some(f=>f.endsWith('.wasm')))throw new Error('Missing WASM runtime');
}finally{
  await rm(temp,{recursive:true,force:true});
}
