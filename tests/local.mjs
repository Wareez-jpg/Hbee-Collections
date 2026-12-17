// Disposable local test only. Implements the subset used by this admin.
// No real accounts, no network dependency and no persistent database.
import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {createServer as vite} from 'vite'
import {asUser,admin} from './fixture.mjs'
const blobs=new Map()
const sessions=new Set()
const origin='http://127.0.0.1:5198'
const api='http://127.0.0.1:5199'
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
    if(path==='/rest/v1/products'){
      if(method==='GET'){
        const rows=await query('select * from products order by created_at desc')
        return send(rows.filter(p=>!url.searchParams.has('published')||p.published))
      }
      const p=JSON.parse(body)
      const values=[p.name,p.category,p.description,p.price,p.stock,p.photo_path,p.published]
      const rows=method==='POST'?
        await query('insert into products(name,category,description,price,stock,photo_path,published) values ($1,$2,$3,$4,$5,$6,$7) returning id',values):
        await query('update products set name=$1,category=$2,description=$3,price=$4,stock=$5,photo_path=$6,published=$7 where id=$8 returning id',[...values,url.searchParams.get('id').slice(3)])
      if(!rows.length)throw Error()
      return send(rows[0])
    }
    if(path.startsWith('/storage/v1/object/')){
      const key=path.split('/').pop()
      if(method==='POST'){
        const form=await new Request(url,{method,headers:req.headers,body}).formData()
        const file=[...form.values()].find(v=>typeof v!=='string')
        await query("insert into storage.objects values ('product-photos',$1)",[key])
        blobs.set(key,Buffer.from(await file.arrayBuffer()))
        return send({Key:'product-photos/'+key})
      }
      if(method==='DELETE'){
        const removed=[]
        for(const name of JSON.parse(body).prefixes){
          if((await query('delete from storage.objects where name=$1 returning name',[name])).length){
            blobs.delete(name);removed.push({name})
          }
        }
        return send(removed)
      }
      if(method==='GET' && (await query('select name from storage.objects where name=$1',[key])).length){
        res.setHeader('content-type','image/jpeg')
        return res.end(blobs.get(key))
      }
    }
    throw Error()
  }catch(e){console.log(method,path,e.code||'denied');res.statusCode=403;send({message:'denied'})}
}).listen(5199,'127.0.0.1')
const app=await vite({envDir:false,define:{
  'import.meta.env.VITE_SUPABASE_URL':JSON.stringify(api),
  'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('sb_publishable_local_test')
},server:{host:'127.0.0.1',port:5198,strictPort:true}})
await app.listen()
console.log(origin+'/#admin')
