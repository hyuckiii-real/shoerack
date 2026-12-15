// Runs image classification away from the interface thread. No image is sent
// to an inference API. The library and model files are downloaded on request.
let classifier;
self.onmessage=async ({data})=>{
  try{
    if(!classifier){
      self.postMessage({type:'status',message:'이미지 모델을 불러오고 있어요. 처음에는 시간이 걸릴 수 있어요.'});
      const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
      if(env.backends.onnx?.wasm){
        env.backends.onnx.wasm.numThreads=1;
        env.backends.onnx.wasm.proxy=false;
      }
      classifier=await pipeline('zero-shot-image-classification','Xenova/clip-vit-base-patch32',{
        device:'wasm',dtype:'q8',
        progress_callback:p=>{
          if(p.status==='progress' && Number.isFinite(p.progress)){
            self.postMessage({type:'status',message:`모델 자료 불러오는 중 · 파일 ${Math.round(p.progress)}%`});
          }
        }
      });
    }
    self.postMessage({type:'status',message:'사진에서 브랜드 후보를 비교하고 있어요.'});
    const brands=data.brands;
    const labels=[...brands.map(b=>`${b} brand shoe`),'a shoe with an unknown brand','a shoe without a visible logo'];
    const result=await classifier(data.image,labels);
    const candidates=result.slice(0,3).map(r=>brands.find(b=>r.label===`${b} brand shoe`)).filter(Boolean);
    const uncertain=!brands.some(b=>result[0]?.label===`${b} brand shoe`);
    self.postMessage({type:'result',candidates,uncertain});
  }catch(error){
    self.postMessage({type:'error',message:String(error?.message||error)});
  }
};
