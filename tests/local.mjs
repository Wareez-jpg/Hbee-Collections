// Disposable local test only. Implements the subset used by this admin.
// No real accounts, no network dependency and no persistent database.
import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {createServer as vite} from 'vite'
import {asUser,admin} from './fixture.mjs'
const blobs=new Map()
const sessions=new Set()
const origin='http://127.0.0.1:5202'
const api='http://127.0.0.1:5203'
const user={id:admin,email:'owner@example.test',role:'authenticated',aud:'authenticated',app_metadata:{},user_metadata:{}}
createServer(async(req,res)=>{
  const url=new URL(req.url,api)
  const path=url.pathname
  const method=req.method
  const token=req.headers.authorization?.slice(7)
  const uid=sessions.has(token)?admin:null
  const query=(sql,args)=>asUser(uid,sql,args)
  res.setHeader('access-control-allow-origin',origin)
  res.setHeader('access-control-allow-methods','GET,POST,PATCH,DELETE,OPTIONS')
  res.setHeader('access-control-allow-headers','*')
  res.setHeader('content-type','application/json')
  const send=data=>res.end(JSON.stringify(data))
  if(method==='OPTIONS')return res.end()
  const chunks=[]
  for await(const part of req)chunks.push(part)
  const body=Buffer.concat(chunks)
  try{
    if(path==='/auth/v1/token'){
      const login=JSON.parse(body)
      if(login.email!==user.email || login.password!=='disposable-test')throw Error()
      const access_token=randomUUID()
      sessions.add(access_token)
      return send({access_token,refresh_token:randomUUID(),expires_in:3600,token_type:'bearer',user})
    }
    if(path==='/auth/v1/logout'){sessions.delete(token);return send({})}
    if(path==='/auth/v1/user' && uid)return send(user)
    if(path==='/rest/v1/product_admins')return send(await query('select user_id from product_admins'))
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
        return send(rows.filter(p=>!url.searchParams.has('published')||p.published))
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
      const values=[p.name,p.category,p.description,p.price,p.stock,p.photo_path,p.published,p.collection??""]
      const rows=method==='POST'?
        await query('insert into products(name,category,description,price,stock,photo_path,published,collection) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id',values):
        await query('update products set name=$1,category=$2,description=$3,price=$4,stock=$5,photo_path=$6,published=$7,collection=$8,archived=$9 where id=$10 and not archived returning id',[...values,p.archived,id])
      if(!rows.length)throw Error()
      return send(rows[0])
    }
    if(path.startsWith('/storage/v1/object/')){
      const bucket=path.split('/').find(part=>['hero-photos','product-photos'].includes(part))
      if(!bucket)throw Error()
      const key=path.split('/').pop()
      if(method==='POST'){
        const form=await new Request(url,{method,headers:req.headers,body}).formData()
        const file=[...form.values()].find(v=>typeof v!=='string')
        await query("insert into storage.objects values ($1,$2)",[bucket,key])
        blobs.set(bucket+key,Buffer.from(await file.arrayBuffer()))
        return send({Key:'product-photos/'+key})
      }
      if(method==='DELETE'){
        const removed=[]
        for(const name of JSON.parse(body).prefixes){
          if((await query('delete from storage.objects where name=$1 and bucket_id=$2 returning name',[name,bucket])).length){
            blobs.delete(bucket+name);removed.push({name})
          }
        }
        return send(removed)
      }
      if(method==='GET' && (await query('select name from storage.objects where name=$1 and bucket_id=$2',[key,bucket])).length){
        res.setHeader('content-type','image/jpeg')
        return res.end(blobs.get(bucket+key))
      }
    }
    throw Error()
  }catch(e){console.log(method,path,e.code||'denied');res.statusCode=403;send({message:'denied'})}
}).listen(5203,'127.0.0.1')
const app=await vite({envDir:false,define:{
  'import.meta.env.VITE_SUPABASE_URL':JSON.stringify(api),
  'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('sb_publishable_local_test')
},server:{host:'127.0.0.1',port:5202,strictPort:true}})
await app.listen()
console.log(origin+'/#admin')
