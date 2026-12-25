// Start the documented demo in its own process. Never use a pre-existing server.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'

const scripts=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).scripts
const [node,...args]=scripts['dev:demo'].split(' ')
assert.equal(node,'node')
assert.deepEqual(args,['tests/local.mjs','--orders','--sample','--ephemeral'])
const origin='http://127.0.0.1:5186'
const api='http://127.0.0.1:5187'
const server=spawn(process.execPath,args,{stdio:['ignore','pipe','inherit']})
const closed=once(server,'close')
async function request(path,body,token){
  const headers={origin,'Content-Type':'application/json'}
  if(token)headers.authorization='Bearer '+token
  const response=await fetch(api+path,{method:body?'POST':'GET',body:JSON.stringify(body),
    headers,redirect:'error',signal:AbortSignal.timeout(5000)})
  assert.equal(response.status,200,path)
  return response.json()
}
try{
  await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Demo startup timed out')),30000)
    const finish=()=>{clearTimeout(timeout);resolve()}
    let log=''
    server.stdout.on('data',chunk=>{
      log+=chunk
      if(log.includes('Disposable local demo.'))finish()
    })
    server.once('exit',()=>{clearTimeout(timeout);reject(Error('Demo exited before startup. Check ports 5186 and 5187.'))})
    server.once('error',error=>{clearTimeout(timeout);reject(error)})
  })
  const page=await fetch(origin,{redirect:'error',signal:AbortSignal.timeout(5000)})
  assert.match(await page.text(),/main\.jsx/)
  const products=await request('/rest/v1/products')
  assert.ok(products.some(item=>item.name==='Test necklace'))
  for(const [role,password] of [['owner','disposable-test'],['sales','sales-local-test'],['developer','developer-local-test']]){
    const {access_token}=await request('/auth/v1/token?grant_type=password',{email:role+'@example.test',password})
    assert.ok(access_token)
    const profile=await request('/rest/v1/rpc/my_staff_access',{},access_token)
    assert.equal(profile.role,role)
    const orders=await request('/rest/v1/orders',undefined,access_token)
    assert.equal(orders.length,role==='developer'?0:1)
    const pages=await request('/rest/v1/content_pages',undefined,access_token)
    assert.equal(pages.length,role==='owner'?5:0)
    if(role==='owner'){
      const contact=pages.find(page=>page.slug==='contact')
      const live=await request('/rest/v1/rpc/edit_content',{
        page_slug:'contact',expected:contact.revision,operation:'publish',document:contact.draft
      },access_token)
      assert.deepEqual(await request('/rest/v1/rpc/store_pages',{}),{contact:live.published})
    }
  }
  console.log('PASS: demo startup, sample catalogue, three local sign-ins and order visibility')
}finally{
  if(server.exitCode===null)server.kill()
  await closed
}
