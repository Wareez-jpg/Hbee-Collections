import {readBrand} from '../server/branding.mjs'
import {sendStaffNotices} from '../server/staffNotices.mjs'
import {createClient} from '@supabase/supabase-js'

const validRole=role=>typeof role==='string'&&(['sales','developer'].includes(role)||/^custom:[0-9a-f-]{36}$/.test(role))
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
    if(action==='health'){
      if(roleName!=='developer'&&(!roleName?.startsWith('custom:')||!(await command('health')).ok))return denied()
      return {status:200,body:{emailConfigured:backend.emailConfigured===true}}
    }
    if(roleName!=='owner')return denied()
    if(action==='list')return {status:200,body:await command('list')}
    async function notify(){
      try{await backend.flushNotices?.()}catch{ /* Committed changes remain effective. Pending notices are visible to the Owner. */ }
    }
    if(action==='retryNotices'){
      await notify()
      return {status:200,body:{ok:true}}
    }
    if(action==='delete'){
      if(!idPattern.test(id)||id===actor||typeof email!=='string'||!email.trim())return denied()
      return {status:200,body:await command('delete',{id,email:email.trim()})}
    }
    if(action==='saveRole'){
      const {permissions}=req.body
      if(typeof name!=='string'||!name.trim()||name.length>48||(role!=null&&(!validRole(role)||!role.startsWith('custom:')))||
        !Array.isArray(permissions)||!permissions.length||permissions.some(p=>!['products','orders','diagnostics','discounts'].includes(p)))
        return fail(400,'Choose a role name and at least one permission.')
      const body=await command('saveRole',{name:name.trim(),role,permissions})
      if(role)await notify()
      return {status:200,body}
    }
    if(action==='restore'){
      if(!idPattern.test(id)||id===actor||!validRole(role)||typeof email!=='string')return denied()
      return {status:200,body:await command('restore',{id,email,role})}
    }
    if(action==='resend'){
      if(!idPattern.test(id)||id===actor)return denied()
      const {people}=await command('list')
      const pending=people.find(p=>p.id===id&&p.status==='invited'&&validRole(p.role))
      if(!pending?.email)return denied()
      if(!await backend.setupLink(pending.email,origin+'/?staff=invite'))
        return fail(409,'Unable to send setup link. Check email limits and try again later.')
      return {status:200,body:{ok:true}}
    }
    if(action==='invite'){
      if(!validRole(role)||typeof name!=='string'||!name.trim()||name.length>80||
        typeof email!=='string'||email.length>254||!/^\S+@[^@\s]+\.[^@\s]+$/.test(email))return fail(400,'Check the name, email and role.')
      const address=email.toLowerCase()
      const team=await command('list')
      if(!team.roles.some(r=>r.code===role))return denied()
      const existing=team.people.find(p=>p.email?.toLowerCase()===address)
      if(existing)return fail(409,existing.status==='revoked'?'Use Restore access on the existing account.':'This person is already listed. Check their status under Team.')
      const invited=await backend.invite(address,origin+'/?staff=invite')
      if(!invited)return fail(409,'Invitation unavailable. Check for an existing account or sender restrictions. External recipients require custom SMTP.')
      await command('invite',{id:invited,role,name:name.trim(),email:address})
    }else{
      if(!idPattern.test(id)||id===actor||!['change','revoke'].includes(action)||
         (action==='change'&&!validRole(role)))return denied()
      await command(action,{id,role:action==='change'?role:undefined})
      await notify()
    }
    return {status:200,body:{ok:true}}
  }catch(error){
    if(error?.code==='HB001')return fail(409,'Transfer ownership of stored files in Supabase before deleting this login. No files were removed.')
    if(req.body?.action==='saveRole'&&error?.code==='23505')return fail(409,'That role name is already in use.')
    return fail(403,'Request rejected. Refresh and check the account status.')
  }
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
    flushNotices:()=>sendStaffNotices(service),
    async setupLink(email,redirectTo){
      const {error}=await service.auth.resetPasswordForEmail(email,{redirectTo})
      return !error
    },
    async verify(token){
      const {data,error}=await service.auth.getUser(token)
      return !error&&data.user?.id
    },
    async role(){
      // Keep the caller's signed session and MFA assurance level for the database gate.
      const response=await fetch(new URL('/rest/v1/rpc/my_staff_role',url),{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
        headers:{apikey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY,authorization:req.headers.authorization,
          'Content-Type':'application/json'},body:'{}'
      })
      return response.ok?await response.json():null
    },
    async invite(email,redirectTo){
      const brand=await readBrand(url,key)
      const {data,error}=await service.auth.admin.inviteUserByEmail(email,{redirectTo,data:{staff_business:brand.name}})
      return !error&&data.user?.id
    },
    async command(actor_id,command,payload){
      const {data,error}=await service.rpc('staff_command',{actor_id,command,payload})
      if(error)throw error // Only sanitized errors reach the browser.
      return data
    }
  })
  return res.status(result.status).json(result.body)
}
