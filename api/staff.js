import {createClient} from '@supabase/supabase-js'

const roles=['sales','developer']
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fail=(status,message)=>({status,body:{error:message}})
const denied=()=>fail(403,'Access denied. Check your account or sign in again.')

// Never pass browser-provided identity, redirect URLs or auth metadata to the admin client.
export async function staffRequest(req,origin,backend){
  const headers=req.headers
  if(req.method!=='POST'||headers.origin!==origin||!/^application\/json\b/i.test(headers['content-type']||'')||
     !/^Bearer [^\s]+$/.test(headers.authorization||''))return denied()
  try{
    const actor=await backend.verify(headers.authorization.slice(7))
    if(!actor)return denied()
    const {action,id,role,name,email}=req.body||{}
    const command=(op,data={})=>backend.command(actor,op,data)
    if(action==='activate')return {status:200,body:await command('activate')}
    const roleName=await backend.role(actor)
    if(action==='health'&&roleName==='developer')return {status:200,body:{emailConfigured:backend.emailConfigured===true}}
    if(roleName!=='owner')return denied()
    if(action==='list')return {status:200,body:await command('list')}
    if(action==='resend'){
      if(!idPattern.test(id)||id===actor)return denied()
      const {people}=await command('list')
      const pending=people.find(p=>p.id===id&&p.status==='invited'&&roles.includes(p.role))
      if(!pending?.email)return denied()
      if(!await backend.setupLink(pending.email,origin+'/?staff=invite'))
        return fail(409,'Unable to send setup link. Check email limits and try again later.')
      return {status:200,body:{ok:true}}
    }
    if(action==='invite'){
      if(!roles.includes(role)||typeof name!=='string'||!name.trim()||name.length>80||
        typeof email!=='string'||email.length>254||!/^\S+@[^@\s]+\.[^@\s]+$/.test(email))return fail(400,'Check the name, email and role.')
      const address=email.toLowerCase()
      const invited=await backend.invite(address,origin+'/?staff=invite')
      if(!invited)return fail(409,'Invitation unavailable. Check for an existing account or sender restrictions. External recipients require custom SMTP.')
      await command('invite',{id:invited,role,name:name.trim(),email:address})
    }else{
      if(!idPattern.test(id)||id===actor||!['change','revoke'].includes(action)||
         (action==='change'&&!roles.includes(role)))return denied()
      await command(action,{id,role:action==='change'?role:undefined})
    }
    return {status:200,body:{ok:true}}
  }catch{return fail(403,'Request rejected. Refresh and check the account status.')}
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  const {VITE_SUPABASE_URL:url,STAFF_SITE_ORIGIN:configured,VERCEL_ENV}=process.env
  if(VERCEL_ENV==='preview')return res.status(403).json({error:'Staff changes disabled in preview.'})
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY
  const origin=configured||(VERCEL_ENV==='production'?'https://hbee-collections.vercel.app':'')
  if(!url||!key||!origin||!/^https:\/\/[a-z0-9.-]+$/i.test(origin)||req.headers.host!==new URL(origin).host)
    return res.status(503).json({error:'Staff management is not configured.'})
  const service=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
  const result=await staffRequest(req,origin,{
    emailConfigured:Boolean(process.env.RESEND_API_KEY?.trim()&&process.env.HBEE_ORDER_EMAIL?.trim()),
    async setupLink(email,redirectTo){
      const {error}=await service.auth.resetPasswordForEmail(email,{redirectTo})
      return !error
    },
    async verify(token){
      const {data,error}=await service.auth.getUser(token)
      return !error&&data.user?.id
    },
    async role(actor){
      const {data,error}=await service.from('product_admins').select('staff_role').eq('user_id',actor).eq('status','active').single()
      return !error&&data?.staff_role
    },
    async invite(email,redirectTo){
      const {data,error}=await service.auth.admin.inviteUserByEmail(email,{redirectTo})
      return !error&&data.user?.id
    },
    async command(actor_id,command,payload){
      const {data,error}=await service.rpc('staff_command',{actor_id,command,payload})
      if(error)throw error
      return data
    }
  })
  return res.status(result.status).json(result.body)
}
