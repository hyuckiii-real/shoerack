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
    const variants=[data.image];
    // Sideways phone photos can reduce the quality of image matching.
    if(typeof OffscreenCanvas!=='undefined' && typeof createImageBitmap==='function'){
      try{
        const bitmap=await createImageBitmap(await (await fetch(data.image)).blob());
        if(bitmap.height>bitmap.width){
          const canvas=new OffscreenCanvas(bitmap.height,bitmap.width);
          const ctx=canvas.getContext('2d');
          ctx.translate(bitmap.height,0);ctx.rotate(Math.PI/2);ctx.drawImage(bitmap,0,0);
          const crop=new OffscreenCanvas(Math.round(canvas.width*.72),Math.round(canvas.height*.88));
          crop.getContext('2d').drawImage(canvas,
            Math.round(canvas.width*.14),Math.round(canvas.height*.06),crop.width,crop.height,
            0,0,crop.width,crop.height);
          variants.splice(0,1,canvas,crop);
        }else{
          const crop=new OffscreenCanvas(Math.round(bitmap.width*.82),Math.round(bitmap.height*.82));
          crop.getContext('2d').drawImage(bitmap,
            Math.round(bitmap.width*.09),Math.round(bitmap.height*.09),crop.width,crop.height,
            0,0,crop.width,crop.height);
          variants.push(crop);
        }
        bitmap.close();
      }catch{/* Use the original image when rotation is unavailable. */}
    }
    const templates=[
      brand=>'a photo of a '+brand+' running shoe with the '+brand+' logo',
      brand=>'a close-up of the '+brand+' logo on a running shoe'
    ];
    const totals=new Map([...brands,'unknown brand','no visible logo'].map(label=>[label,0]));
    let comparisons=0;
    for(const variant of variants){
      for(const template of templates){
        const labels=[...brands.map(template),'a running shoe with an unknown brand','a running shoe with no visible logo'];
        const result=await classifier(variant,labels);
        for(const r of result){
          const brand=brands.find(b=>r.label===template(b));
          const key=brand|| (r.label.includes('unknown brand')?'unknown brand':'no visible logo');
          totals.set(key,totals.get(key)+(r.score||0));
        }
        comparisons++;
      }
    }
    const ranked=[...brands].map(brand=>[brand,totals.get(brand)/comparisons]).sort((a,b)=>b[1]-a[1]);
    const candidates=ranked.slice(0,5).map(([brand])=>brand);
    const uncertain=Math.max(totals.get('unknown brand'),totals.get('no visible logo'))/comparisons>ranked[0][1];
    self.postMessage({type:'result',candidates,uncertain,allBrands:brands});
  }catch(error){
    const message=String(error?.message||error).replace(/data:[^\s"]+/g,'[사진]').slice(0,400);
    self.postMessage({type:'error',stage,message});
  }
};
