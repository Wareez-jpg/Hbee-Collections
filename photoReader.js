import {createWorker,PSM} from 'tesseract.js'

export async function reader(){
  const worker=await createWorker('eng',1,{
    workerPath:'/ocr/worker.min.js',workerBlobURL:false,corePath:'/ocr/core.js',
    langPath:'/ocr',cacheMethod:'none',errorHandler:()=>{}
  })
  await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT})
  return worker
}
