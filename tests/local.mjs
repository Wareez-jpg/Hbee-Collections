import {staffRequest} from '../api/staff.js'
import {insertBatch} from './insertBatch.mjs'
import {localBusinessSql,followups,processStock} from '../server/localBusiness.mjs'
import {checkoutLimit,saveTestOrder} from '../server/localCheckout.mjs'
import {cleanName} from '../adminName.js'
import {previewUpdates,localNotice} from '../server/customerUpdates.mjs'
// Local development only. Implements the subset used by this admin.
// Email delivery is an explicit opt-in. The default fixture stays offline.
import {loadMailSettings,processAlert} from '../server/ownerEmail.mjs'
import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {createServer as vite} from 'vite'
import {fileURLToPath} from 'node:url'
import {once} from 'node:events'
import {openDatabase,admin} from './localDatabase.mjs'
import {seedLocal} from './seedLocal.mjs'
const sessions=new Map()
const retryAfter=checkoutLimit()
const ephemeral=process.argv.includes('--ephemeral')
if(ephemeral && process.argv.includes('--owner-email'))throw Error('Disposable demos cannot send email.')
const orders=process.argv.includes('--orders')
const mail=orders&&process.argv.includes('--owner-email')?loadMailSettings():null
const sample=orders && process.argv.includes('--sample')
const port=mail?5232:process.argv.includes('--default-port')?5195:orders?5186:5202
const origin='http://127.0.0.1:'+port
const api='http://127.0.0.1:'+(port+1)
// Bind first so a second dev server cannot open the same PostgreSQL files.
const server=createServer()
let ready=false
server.on('request',(req,res)=>{
  if(!ready || req.headers.host!==new URL(api).host)return res.writeHead(503).end()
  handle(req,res)
})
server.listen(port+1,'127.0.0.1')
await once(server,'listening')
const directory=orders && !mail && !ephemeral ? fileURLToPath(new URL('../../Hbee-local-data',import.meta.url)) : undefined
const store=await openDatabase(directory)
const {db,asUser}=store
// The isolated fixture stores image bytes in PostgreSQL, unlike hosted Storage.
async function sweepLocalTrash(){
  await db.transaction(async tx=>{
    const {rows}=await tx.query('select expire_trash() as path')
    for(const {path} of rows){
      await tx.query("delete from storage.objects where bucket_id='product-photos' and name=$1",[path])
      await tx.query('delete from expired_photos where path=$1',[path])
    }
  })
}
await sweepLocalTrash()
const sweep=setInterval(()=>sweepLocalTrash().catch(()=>console.error('Local Trash cleanup failed')),3600000)
if(orders)await seedLocal(store,sample)
if(orders)await store.once('local business v1',tx=>tx.exec(localBusinessSql))
await store.once('welcome name',tx=>tx.exec("alter table auth.users add column greeting text default 'Wareez'"))
const [{greeting}]=(await db.query('select greeting from auth.users where id=$1',[admin])).rows
const owner={id:admin,email:'owner@example.test',role:'authenticated',aud:'authenticated',app_metadata:{},user_metadata:{hbee_name:greeting}}
const invitations=new Map()
const accounts=[{user:owner,password:'disposable-test'}]
if(ephemeral){
  for(const role of ['sales','developer']){
    const id=randomUUID(),email=role+'@example.test'
    await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,email])
    await db.query('insert into product_admins(user_id,staff_role,display_name) values($1,$2,$2)',[id,role])
    accounts.push({user:{...owner,id,email,user_metadata:{hbee_name:role}},password:role+'-local-test'})
  }
}
async function handle(req,res){
  const url=new URL(req.url,api)
  const path=url.pathname
  const method=req.method
  const token=req.headers.authorization?.slice(7)
  const user=sessions.get(token)
  const uid=user?.id||null
  const query=(sql,args)=>asUser(uid,sql,args)
  res.setHeader('access-control-allow-origin',origin)
  res.setHeader('access-control-allow-methods','GET,POST,PUT,PATCH,DELETE,OPTIONS')
  res.setHeader('access-control-allow-headers','*')
  res.setHeader('content-type','application/json')
  const send=data=>res.end(JSON.stringify(data))
  if(method==='OPTIONS')return res.end()
  if(req.headers.origin && req.headers.origin!==origin){res.statusCode=403;return send({})}
  res.setHeader('Cache-Control','no-store')
  const checkout=orders && path==='/rest/v1/rpc/place_test_order' && method==='POST'
  if(checkout){
    const delay=retryAfter()
    if(delay){
      res.setHeader('Retry-After',delay)
      res.statusCode=429
      return send({code:'checkout_limit',message:'Too many checkout attempts.'})
    }
  }
  const chunks=[]
  let size=0
  for await(const part of req){
    size+=part.length
    if(size>(path.startsWith('/storage/')?6_000_000:path==='/rest/v1/rpc/edit_content'?96000:32000)){res.statusCode=413;return send({})}
    chunks.push(part)
  }
  const body=Buffer.concat(chunks)
  try{
    if(path==='/api/staff'){
      const result=await staffRequest({headers:req.headers,method,body:JSON.parse(body)},origin,{
        verify:key=>sessions.get(key)?.id,
        role:async actor=>(await asUser(actor,'select my_staff_role() as role'))[0].role,
        async invite(email,redirect){
          // Local-only disposable inbox. No external email or real addresses.
          if(!ephemeral||!email.endsWith('@example.test'))return null
          const id=randomUUID(),code=randomUUID()
          await db.query('insert into auth.users(id,email,invited_at) values($1,$2,now())',[id,email])
          invitations.set(code,{id,email,expires:Date.now()+600000})
          console.log('Disposable invitation for '+email+' '+redirect+'#token_hash='+code)
          return id
        },
        command:async(actor,action,payload)=>(await db.query('select staff_command($1,$2,$3) as result',[actor,action,JSON.stringify(payload)])).rows[0].result
      })
      res.statusCode=result.status
      return send(result.body)
    }
    if(path==='/rest/v1/content_pages'&&method==='GET')return send(await query('select * from content_pages'))
    if(path==='/rest/v1/rpc/store_pages'&&method==='POST')
      return send((await query('select store_pages() pages'))[0].pages)
    if(path==='/rest/v1/rpc/edit_content'&&method==='POST'){
      const {page_slug,expected,operation,document}=JSON.parse(body)
      return send((await query('select edit_content($1,$2,$3,$4) page',
        [page_slug,expected,operation,JSON.stringify(document)]))[0].page)
    }
    if(path==='/rest/v1/rpc/my_staff_sessions')return send(await query('select * from my_staff_sessions()'))
    if(path==='/rest/v1/rpc/my_staff_access')return send((await query('select my_staff_access() as profile'))[0].profile)
    if(path==='/rest/v1/rpc/staff_can')return send((await query("select staff_can('diagnostics') as ok"))[0].ok)
    if(path==='/rest/v1/rpc/set_staff_name'){
      const {given_name,family_name}=JSON.parse(body)
      return send((await query('select set_staff_name($1,$2) as profile',[given_name,family_name]))[0].profile)
    }
    if(path==='/rest/v1/rpc/my_staff_role')return send((await query('select my_staff_role() as role'))[0].role)
    if(path==='/auth/v1/verify'&&method==='POST'){
      const {token_hash,type}=JSON.parse(body)
      const pending=invitations.get(token_hash)
      if(type!=='invite'||!pending||pending.expires<Date.now())throw Error()
      invitations.delete(token_hash)
      const {id,email}=pending
      await db.query('update auth.users set email_confirmed_at=now() where id=$1',[id])
      const user={...owner,id,email,user_metadata:{}}
      const access_token=randomUUID()
      sessions.set(access_token,user)
      return send({access_token,refresh_token:randomUUID(),expires_in:3600,token_type:'bearer',user})
    }
    if(path==='/rest/v1/rpc/pending_staff_invite')return send((await query('select pending_staff_invite() ok'))[0].ok)
    if(path==='/auth/v1/token'){
      const login=JSON.parse(body)
      const user=accounts.find(a=>a.user.email===login.email&&a.password===login.password)?.user
      if(!user)throw Error()
      const access_token=randomUUID()
      sessions.set(access_token,user)
      return send({access_token,refresh_token:randomUUID(),expires_in:3600,token_type:'bearer',user})
    }
    if(path==='/auth/v1/logout'){sessions.delete(token);return send({})}
    if(path==='/auth/v1/user' && uid){
      if(method==='PUT'){
        const {password,data}=JSON.parse(body)
        if(password&&password.length>=12&&ephemeral&&(await query('select pending_staff_invite() ok'))[0].ok){
          await db.query("update auth.users set encrypted_password='fixture' where id=$1",[uid])
          accounts.push({user,password})
          return send(user)
        }
        const name=cleanName(data?.hbee_name)
        if(!name)throw Error()
        await db.query('update auth.users set greeting=$1 where id=$2',[name,uid])
        user.user_metadata.hbee_name=name
      }
      return send(user)
    }
    if(orders && path==='/rest/v1/rpc/followups' && method==='POST'){
      return send(await followups(db,asUser,uid,JSON.parse(body)))
    }
    if(path==='/rest/v1/product_admins')return send(await query('select user_id from product_admins'))
    if(orders && ['/rest/v1/rpc/preview_updates','/rest/v1/rpc/local_notice'].includes(path) && method==='POST'){
      if(uid!==admin)throw Error()
      const {order_key,event}=JSON.parse(body)
      const [order]=await query('select * from orders where id=$1',[order_key])
      const [{link}]=await query('select owner_tracking_link($1) as link',[order_key])
      ;[order.brand]=await query('select name,caption from business_settings where id=1')
      order.order_items=await query('select * from order_items where order_id=$1',[order_key])
      if(path.endsWith('/local_notice')){
        order.order_events=await query('select status from order_events where order_id=$1',[order_key])
        const notice=localNotice(order,event,link,origin)
        if(!notice)throw Error()
        return send(notice)
      }
      return send(previewUpdates(order,link,origin))
    }
    if(orders && path==='/rest/v1/rpc/track_order' && method==='POST'){
      const {link_token}=JSON.parse(body)
      return send((await query('select track_order($1) as data',[link_token]))[0].data)
    }
    if(orders && path==='/rest/v1/rpc/owner_tracking_link' && method==='POST'){
      const {order_key}=JSON.parse(body)
      return send((await query('select owner_tracking_link($1) as link',[order_key]))[0].link)
    }
    if(checkout){
      if((sample&&mail)||req.headers.origin!==origin)throw Error()
      return send(await saveTestOrder(db,JSON.parse(body)))
    }
    if(orders && path==='/rest/v1/orders' && method==='GET'){
      const rows=await query('select * from orders order by created_at desc')
      for(const row of rows){
        row.owner_alerts=(await query('select state,failure from owner_alerts where order_id=$1',[row.id]))[0]
        row.order_items=await query('select * from order_items where order_id=$1',[row.id])
        row.order_events=await query('select * from order_events where order_id=$1 order by created_at',[row.id])
      }
      return send(rows)
    }
    if(orders && path==='/rest/v1/rpc/advance_order' && method==='POST'){
      const {order_key,expected,destination,tracking_code}=JSON.parse(body)
      await query('select advance_order($1,$2,$3,$4)',[order_key,expected,destination,tracking_code])
      return send(null)
    }
    if(orders && path==='/rest/v1/delivery_areas'){
      if(method==='GET')return send(await query('select * from delivery_areas order by name'))
      const {name,fee,active}=JSON.parse(body)
      if(method==='POST')await query('insert into delivery_areas(name,fee) values ($1,$2)',[name,fee])
      else if(method==='PATCH'){
        const rows=await query('update delivery_areas set name=$1,fee=$2,active=$3 where id=$4 returning id',
          [name,fee,active,url.searchParams.get('id').slice(3)])
        if(!rows.length)throw Error()
      }else throw Error()
      return send(null)
    }
    if(path==='/rest/v1/rpc/shop_display')return send((await query('select shop_display() as result'))[0].result)
    if(path==='/rest/v1/rpc/product_trash'&&method==='POST'){
      const {piece,expected_revision,restore}=JSON.parse(body)
      return send((await query('select product_trash($1,$2,$3) as result',[piece,expected_revision,restore]))[0].result)
    }
    if(path==='/rest/v1/home_displays'){
      if(method==='GET')return send((await query('select * from home_displays'))[0])
      if(method!=='PATCH')throw Error()
      const p=JSON.parse(body)
      const [saved]=await query('update home_displays set featured=$1,arrivals=$2,banners=$3,revision=$4 where revision=$5 returning *',
        [p.featured,p.arrivals,JSON.stringify(p.banners),p.revision,url.searchParams.get('revision').slice(3)])
      if(!saved)throw Error()
      return send(saved)
    }
    if(path==='/rest/v1/rpc/discount_quote'&&method==='POST'){
      const {coupon,amount}=JSON.parse(body)
      return send((await query('select discount_quote($1,$2) as result',[coupon,amount]))[0].result)
    }
    if(path==='/rest/v1/discount_codes'){
      if(method==='GET')return send(await query('select * from discount_codes order by code'))
      const p=JSON.parse(body)
      const values=[p.percent,p.minimum,p.ends,p.active,p.revision]
      const [saved]=method==='POST'?await query('insert into discount_codes(percent,minimum,ends,active,revision,code) values($1,$2,$3,$4,$5,$6) returning *',[...values,p.code]):
        method==='PATCH'?await query('update discount_codes set percent=$1,minimum=$2,ends=$3,active=$4,revision=$5 where code=$6 and revision=$7 returning *',[...values,url.searchParams.get('code').slice(3),url.searchParams.get('revision').slice(3)]):[]
      if(!saved)throw Error()
      return send(saved)
    }
    if(path==='/rest/v1/business_settings'){
      if(method==='GET')return send((await query('select * from business_settings'))[0])
      if(method!=='PATCH')throw Error()
      const p=JSON.parse(body)
      const [saved]=await query(`update business_settings set name=$1,caption=$2,description=$3,
        phone=$4,chat=$5,handle=$6,email=$7,hours=$8,location=$9,threshold=$10,revision=$11,stock_email=$13,images=coalesce($14,images),headline=coalesce($15,headline)
        where revision=$12 returning *`,[p.name,p.caption,p.description,p.phone,p.chat,p.handle,
        p.email,p.hours,p.location,p.threshold,p.revision,url.searchParams.get('revision').slice(3),p.stock_email??false,p.images?JSON.stringify(p.images):null,p.headline??null])
      if(!saved)throw Error()
      return send(saved)
    }
    if(path==='/rest/v1/homepage'){
      if(method==='GET')return send((await query('select * from homepage'))[0])
      if(method!=='PATCH')throw Error()
      const {slides,revision}=JSON.parse(body)
      const [saved]=await query('update homepage set slides=$1, revision=$2 where revision=$3 returning *',
        [slides,revision,url.searchParams.get('revision').slice(3)])
      if(!saved)throw Error()
      return send(saved)
    }
    if(path==='/rest/v1/products'){
      if(method==='GET'){
        const rows=await query('select * from products order by created_at desc')
        return send(rows.filter(p=>!url.searchParams.has('published')||p.published).map(p=>({...p,price:p.price===null?null:Number(p.price)})))
      }
      const id=url.searchParams.get('id')?.slice(3)
      if(method==='DELETE'){
        const [row]=await query('delete from products where id=$1 and archived returning photo_path',[id])
        if(!row)throw Error()
        return send(row)
      }
      const p=JSON.parse(body)
      if(method==='PATCH' && !('name' in p)){
        const [row]=await query('update products set archived=false,published=false where id=$1 and archived returning id',[id])
        if(!row)throw Error()
        return send(row)
      }
      if(method==='POST'&&Array.isArray(p))return send(await insertBatch(query,p))
      const values=[p.name,p.category,p.description,p.price,p.stock,p.photo_path,p.published,p.collection??"",p.finder_tags??[],p.purity??"",p.weight_g??null,p.weight_basis??"",p.length_value??null,p.length_unit??"",p.angle_paths??[]]
      const filter=key=>url.searchParams.get(key)?.replace(/^eq[.]/,'')
      const rows=method==='POST'?
        await query('insert into products(name,category,description,price,stock,photo_path,published,collection,finder_tags,purity,weight_g,weight_basis,length_value,length_unit,angle_paths) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id',values):
        await query('update products set name=$1,category=$2,description=$3,price=$4,stock=$5,photo_path=$6,published=$7,collection=$8,finder_tags=$9,purity=$10,weight_g=$11,weight_basis=$12,length_value=$13,length_unit=$14,angle_paths=$15,archived=$16 where id=$17 and not archived and stock=$18 and revision=$19 returning id',[...values,p.archived,id,filter('stock'),filter('revision')])
      if(!rows.length){res.statusCode=406;return send({code:'PGRST116',message:'Product changed'})}
      return send(rows[0])
    }
    if(path.startsWith('/storage/v1/object/')){
      const bucket=path.split('/').find(part=>['hero-photos','product-photos','branding'].includes(part))
      if(!bucket)throw Error()
      const key=path.split('/').pop()
      if(method==='POST'){
        const form=await new Request(url,{method,headers:req.headers,body}).formData()
        const file=[...form.values()].find(v=>typeof v!=='string')
        await query('insert into storage.objects(bucket_id,name,photo) values ($1,$2,$3)',[bucket,key,Buffer.from(await file.arrayBuffer())])
        return send({Key:bucket+'/'+key})
      }
      if(method==='DELETE'){
        const removed=[]
        for(const name of JSON.parse(body).prefixes){
          if((await query('delete from storage.objects where name=$1 and bucket_id=$2 returning name',[name,bucket])).length){
            removed.push({name})
          }
        }
        return send(removed)
      }
      if(method==='GET'){
        const [row]=await query('select photo from storage.objects where name=$1 and bucket_id=$2',[key,bucket])
        if(!row?.photo)throw Error()
        res.setHeader('content-type',row.photo[0]===137?'image/png':row.photo[0]===82?'image/webp':'image/jpeg')
        return res.end(row.photo)
      }
    }
    throw Error()
  }catch(e){console.log(method,path,e.code||'denied');res.statusCode=403;send({message:'denied',code:e.code})}
}
const app=await vite({envDir:false,define:{
  'import.meta.env.VITE_PRACTICE':JSON.stringify(sample&&!mail),
  'import.meta.env.VITE_LOCAL_SESSION':JSON.stringify('local-'+randomUUID()),
  'import.meta.env.VITE_OWNER_MAIL_ENABLED':JSON.stringify(Boolean(mail)),
  'import.meta.env.VITE_ORDER_TEST':JSON.stringify(orders),
  'import.meta.env.VITE_SUPABASE_URL':JSON.stringify(api),
  'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('sb_publishable_local_test')
},server:{host:'127.0.0.1',port,strictPort:true}})
ready=true
await app.listen()
async function shutdown(){
  if(!ready)return
  ready=false
  clearInterval(sweep)
  await app.close()
  await db.close()
  server.close()
}
process.once('SIGINT',shutdown)
process.once('SIGTERM',shutdown)
console.log('Shop   '+origin+'/')
console.log('Admin  '+origin+'/#admin')
if(ephemeral)console.log('Disposable local demo. Use only the fictional accounts in README.md. Restart to reset.')
if(directory) console.log('Local test data only. Saved in ../Hbee-local-data. No mail or payments. See STAGE3.md for sign-in.')

if(sample){
  const [order]=(await db.query('select reference from orders order by created_at desc limit 1')).rows
  if(order)console.log('Latest order '+origin+'/#admin/orders/'+order.reference)
}
if(mail){
  console.log('Owner test emails enabled. Use fictional orders only.')
  async function drain(){
    try{
      if(process.argv.includes('--stock-email'))await processStock(db,mail)
      const result=await processAlert(db,mail)
      if(result)console.log('Owner email status: '+result)
    }
    catch{console.error('Owner email worker paused. Will retry.')}
    finally{setTimeout(drain,2500)}
  }
  drain()
}
