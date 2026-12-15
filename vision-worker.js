// Runs image classification away from the interface thread. No image is sent
// to an inference API. The library and model files are downloaded on request.
let classifier;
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
    self.postMessage({type:'status',message:'사진에서 브랜드 후보를 비교하고 있어요.'});
    const brands=data.brands;
    const labels=[...brands.map(b=>`${b} brand running shoe with its logo`),'a shoe with an unknown brand','a shoe without a visible logo'];
    const variants=[data.image];
    // Sideways phone photos can reduce the quality of image matching.
    if(typeof OffscreenCanvas!=='undefined' && typeof createImageBitmap==='function'){
      try{
        const bitmap=await createImageBitmap(await (await fetch(data.image)).blob());
        if(bitmap.height>bitmap.width){
          const canvas=new OffscreenCanvas(bitmap.height,bitmap.width);
          const ctx=canvas.getContext('2d');
          ctx.translate(bitmap.height,0);ctx.rotate(Math.PI/2);ctx.drawImage(bitmap,0,0);
          variants.push(canvas);
        }
        bitmap.close();
      }catch{/* Use the original image when rotation is unavailable. */}
    }
    const scores=new Map(labels.map(label=>[label,0]));
    for(const variant of variants){
      const result=await classifier(variant,labels);
      for(const r of result)scores.set(r.label,scores.get(r.label)+(r.score||0));
    }
    const ranked=[...scores].sort((a,b)=>b[1]-a[1]);
    const candidates=ranked.slice(0,3).map(([label])=>brands.find(b=>label===`${b} brand running shoe with its logo`)).filter(Boolean);
    const uncertain=!brands.some(b=>ranked[0]?.[0]===`${b} brand running shoe with its logo`);
    self.postMessage({type:'result',candidates,uncertain});
  }catch(error){
    const message=String(error?.message||error).replace(/data:[^\s"]+/g,'[사진]').slice(0,400);
    self.postMessage({type:'error',stage,message});
  }
};
