import {previewAllowed} from './staffEnvironment.js'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
const resolve=createRequire(import.meta.url).resolve

// Use identical, same-origin OCR paths in Vite dev and the production build.
const assets=new Map([
  ['worker.min.js','tesseract.js/dist/worker.min.js'],
  ['core.js','tesseract.js-core/tesseract-core-lstm.wasm.js'],
  ['eng.traineddata.gz','@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz']
])
const {VERCEL_ENV,VERCEL_GIT_COMMIT_REF,VITE_SUPABASE_URL}=process.env
if(VERCEL_GIT_COMMIT_REF==='codex/staff-permissions'&&!previewAllowed(VERCEL_ENV,VERCEL_GIT_COMMIT_REF,VITE_SUPABASE_URL))
  throw Error('Staff preview requires the isolated test project.')
export default {define:{'import.meta.env.VITE_STAFF_SANDBOX':JSON.stringify(VERCEL_ENV==='preview'&&VERCEL_GIT_COMMIT_REF==='codex/staff-permissions')},plugins:[{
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
