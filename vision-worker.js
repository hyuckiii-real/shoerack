// Analyze each photo with the same model and prompts, then average scores per photo.
let classifier;
const templates=[
  brand=>'a photo of a '+brand+' running shoe with the '+brand+' logo',
  brand=>'a close-up of the '+brand+' logo on a running shoe'
];
async function imageVariants(image){
  const variants=[image];
  if(typeof OffscreenCanvas==='undefined' || typeof createImageBitmap!=='function')return variants;
  let bitmap;
  try{
    bitmap=await createImageBitmap(await (await fetch(image)).blob());
    if(bitmap.height>bitmap.width){
      const canvas=new OffscreenCanvas(bitmap.height,bitmap.width);
      const ctx=canvas.getContext('2d');
      ctx.translate(bitmap.height,0);ctx.rotate(Math.PI/2);ctx.drawImage(bitmap,0,0);
      const crop=new OffscreenCanvas(Math.round(canvas.width*.72),Math.round(canvas.height*.88));
      crop.getContext('2d').drawImage(canvas,Math.round(canvas.width*.14),Math.round(canvas.height*.06),crop.width,crop.height,0,0,crop.width,crop.height);
      return [canvas,crop];
    }
    const crop=new OffscreenCanvas(Math.round(bitmap.width*.82),Math.round(bitmap.height*.82));
    crop.getContext('2d').drawImage(bitmap,Math.round(bitmap.width*.09),Math.round(bitmap.height*.09),crop.width,crop.height,0,0,crop.width,crop.height);
    variants.push(crop);
  }catch{/* Fall back to the original image. */}finally{bitmap?.close();}
  return variants;
}
async function scorePhoto(image,brands){
  const totals=new Map([...brands,'unknown brand','no visible logo'].map(label=>[label,0]));
  const variants=await imageVariants(image);
  let comparisons=0;
  for(const variant of variants){
    for(const template of templates){
      const labels=[...brands.map(template),'a running shoe with an unknown brand','a running shoe with no visible logo'];
      const result=await classifier(variant,labels);
      for(const r of result){
        const brand=brands.find(b=>r.label===template(b));
        const key=brand||(r.label.includes('unknown brand')?'unknown brand':'no visible logo');
        totals.set(key,totals.get(key)+(r.score||0));
      }
      comparisons++;
    }
  }
  return new Map([...totals].map(([key,value])=>[key,value/comparisons]));
}
self.onmessage=async ({data})=>{
  let stage='실행 자료 불러오기';
  try{
    if(!classifier){
      self.postMessage({type:'status',message:'이미지 모델을 불러오고 있어요. 처음에는 시간이 걸릴 수 있어요.'});
      const runtime=data.localRuntime
        ? new URL('./vision-runtime/transformers.min.js',self.location.href).href
        : 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
      const {pipeline,env}=await import(runtime);
      if(env.backends.onnx?.wasm){
        env.backends.onnx.wasm.numThreads=1;
        env.backends.onnx.wasm.proxy=false;
        if(data.localRuntime)env.backends.onnx.wasm.wasmPaths=new URL('./vision-runtime/',self.location.href).href;
      }
      stage='AI 모델 준비';
      classifier=await pipeline('zero-shot-image-classification','Xenova/clip-vit-base-patch32',{
        device:'wasm',dtype:'q8',
        progress_callback:p=>{
          if(p.status==='progress' && Number.isFinite(p.progress)){
            self.postMessage({type:'status',message:`모델 자료 불러오는 중 · 파일 ${Math.round(p.progress)}%`});
          }
        }
      });
    }
    stage='사진 분석';
    const brands=data.brands;
    const images=Array.isArray(data.images)?data.images:[data.image].filter(Boolean);
    if(!images.length || images.length>6 || !Array.isArray(brands) || !brands.length)throw new Error('사진 또는 브랜드 목록이 없어요.');
    const totals=new Map([...brands,'unknown brand','no visible logo'].map(label=>[label,0]));
    const perPhoto=[];
    const rank=scores=>[...brands].sort((a,b)=>scores.get(b)-scores.get(a));
    for(let index=0;index<images.length;index++){
      self.postMessage({type:'status',message:'사진 '+(index+1)+' / '+images.length+' 브랜드 비교 중'});
      const scores=await scorePhoto(images[index],brands);
      for(const [key,value] of scores)totals.set(key,totals.get(key)+value);
      perPhoto.push({index,candidates:rank(scores).slice(0,3)});
    }
    const ranked=rank(totals);
    const votes=perPhoto.filter(p=>p.candidates[0]===ranked[0]).length;
    const uncertain=Math.max(totals.get('unknown brand'),totals.get('no visible logo'))>totals.get(ranked[0]) || (images.length>1 && votes<=images.length/2);
    const disagreement=new Set(perPhoto.map(p=>p.candidates[0])).size>1;
    self.postMessage({type:'result',candidates:ranked.slice(0,5),uncertain,allBrands:ranked,perPhoto,disagreement});
  }catch(error){
    const message=String(error?.message||error).replace(/data:[^\s"]+/g,'[사진]').slice(0,400);
    self.postMessage({type:'error',stage,message});
  }
};
