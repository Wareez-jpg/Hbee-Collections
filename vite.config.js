import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
const resolve=createRequire(import.meta.url).resolve

// Use identical, same-origin OCR paths in Vite dev and the production build.
const assets=new Map([
  ['worker.min.js','tesseract.js/dist/worker.min.js'],
  ['core.js','tesseract.js-core/tesseract-core-lstm.wasm.js'],
  ['eng.traineddata.gz','@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz']
])
export default {plugins:[{
  name:'hbee-ocr-assets',
  configureServer(server){
    server.middlewares.use('/ocr',(req,res,next)=>{
      const key=req.url.slice(1)
      if(!assets.has(key))return next()
      res.setHeader('Content-Type',key.endsWith('.js')?'text/javascript':'application/octet-stream')
      res.end(readFileSync(resolve(assets.get(key))))
    })
  },
  generateBundle(){
    for(const [name,path] of assets)
      this.emitFile({type:'asset',fileName:'ocr/'+name,source:readFileSync(resolve(path))})
  }
}]}
