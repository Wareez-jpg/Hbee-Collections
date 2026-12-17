// Run only against your empty hbee-dev project after publishing a dummy item.
// Uses the public key, never an admin session or password.
import {createClient} from '@supabase/supabase-js'
import assert from 'node:assert/strict'
const url=process.env.VITE_SUPABASE_URL
const key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY
if(!key?.startsWith('sb_publishable_') || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url))
  throw Error('Check the hbee-dev URL and publishable key.')
const visitor=()=>createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
async function read(){
  const client=visitor()
  const {data,error}=await client.from('products').select('*')
  assert.ok(!error,'Visitor read failed')
  assert.ok(data.every(row=>row.published && !row.demo && row.stock>0),'Draft or unavailable product exposed')
  const product=data.find(p=>p.name==='QA Pendant')
  assert.ok(product,'Publish the QA Pendant test draft first')
  const photo=await client.storage.from('product-photos').download(product.photo_path)
  assert.ok(!photo.error && photo.data.size>0 && photo.data.type==='image/jpeg','Missing photo')
  return product
}
const product=await read()
assert.deepEqual(await read(),product)
const result=await visitor().from('products').update({name:product.name}).eq('id',product.id).select('id')
assert.ok(result.error?.code==='42501' || (!result.error && result.data.length===0),'Anonymous update was not confirmed blocked')
console.log('PASS: two fresh visitor reads with a photo, no draft exposure, signed-out update blocked')
