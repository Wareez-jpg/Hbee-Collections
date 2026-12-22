import {staffCallback} from './invite'
import React,{useEffect,useState} from 'react'
import {client,checked,staffSandbox} from './productStore'

const labels={owner:'Owner',sales:'Sales Manager',developer:'Developer'}
async function request(action,values={}){
  const {session}=checked(await client.auth.getSession())
  if(!session)throw Error('Sign in again.')
  const url=import.meta.env.DEV&&import.meta.env.VITE_LOCAL_SESSION?import.meta.env.VITE_SUPABASE_URL:''
  const response=await fetch(url+'/api/staff',{method:'POST',headers:{
    'Content-Type':'application/json',Authorization:'Bearer '+session.access_token
  },body:JSON.stringify({action,...values})})
  const result=await response.json()
  if(!response.ok)throw Error(result.error||'Request failed.')
  return result
}

const capabilities={
  products:'Products, photos, inventory and Trash',
  orders:'Orders, customer details, fulfilment and tracking',
  discounts:'Discount codes',
  diagnostics:'System health and diagnostics'
}

function Role({roles,value,onChange,initial='sales'}){
  return <label>Role<select name="role" value={value} defaultValue={value===undefined?initial:undefined} onChange={onChange}>
    {roles.filter(r=>r.code!=='owner').map(r=><option key={r.code} value={r.code}>{r.title}</option>)}
  </select></label>
}

function RoleEditor({role,run,busy}){
  return <details>
    <summary>{role?'Edit '+role.title:'Create a role'}</summary>
    <form onSubmit={e=>{
      e.preventDefault()
      const form=e.currentTarget,fields=new FormData(form)
      const permissions=fields.getAll('permission')
      if(!permissions.length)return window.alert('Select at least one permission.')
      if(role&&!window.confirm('Apply these changes to everyone assigned to '+role.title+'? Anyone losing permissions will be notified by email.'))return
      run('saveRole',{role:role?.code,name:fields.get('name').trim(),permissions},role?null:form)
    }}>
      <fieldset disabled={busy}>
        <label>Role name<input name="name" placeholder="Inventory assistant" defaultValue={role?.title} required maxLength={48}/></label>
        {Object.entries(capabilities).map(([key,title])=><label className="staffChoice" key={key}>
          <input type="checkbox" name="permission" value={key} defaultChecked={role?.permissions.includes(key)}/>{title}
        </label>)}
        <button className="button">Save role</button>
      </fieldset>
    </form>
  </details>
}

export default function Staff(){
  const [data,setData]=useState(null)
  const [message,show]=useState('')
  const [busy,setBusy]=useState(false)
  async function run(action,values,form){
    setBusy(true)
    show('')
    try{
      let result
      if(action!=='list'){
        result=await request(action,values)
        form?.reset()
      }
      setData(await request('list'))
      show(({retryNotices:'Email queue checked.',delete:'Staff login deleted. The activity history is retained.',saveRole:'Role saved.',restore:result?.status==='invited'?'Restored. Use Send new setup link to finish setup.':'Access restored. They can sign in with their existing password.',invite:'Invitation sent. Access starts after password setup.',resend:'Setup link requested. Open the newest password reset email.',change:'Role updated.',revoke:'Access revoked.'})[action]||'')
    }catch(error){if(action==='list')setData(null);show(error.message)}
    finally{setBusy(false)}
  }
  useEffect(()=>{if(!staffSandbox)run('list')},[])
  const summary=code=>data.roles.find(r=>r.code===code)?.permissions.map(p=>capabilities[p]).join(' · ')
  const title=code=>data.roles.find(r=>r.code===code)?.title||labels[code]||code
  function restore(person,role,form){
    if(window.confirm('Restore '+person.email+' as '+title(role)+' ('+summary(role)+')? Anyone still signed in to a completed account regains access immediately.'))
      run('restore',{id:person.id,email:person.email,role},form)
  }
  const identify=id=>data.people.find(p=>p.id===id)?.email||'Former staff member'
  const team=data?.people.filter(p=>p.status!=='revoked')
  const revoked=data?.people.filter(p=>p.status==='revoked'&&p.role!=='owner')
  function remove(person){
    const email=window.prompt('Permanently delete the login for '+person.name+'? This cannot be restored. A new invitation will be needed to return. Type '+person.email+' to confirm.')
    if(email===null)return
    if(email.trim().toLowerCase()!==person.email.toLowerCase())return show('Email did not match. No account was deleted.')
    run('delete',{id:person.id,email:email.trim()})
  }
  return <section className="staffPanel">
    <a className="inline" href="#admin">← Dashboard</a>
    <h2>Staff &amp; Permissions</h2>
    <p>Create a role or choose Sales Manager or Developer. Only the Owner can manage staff and business identity.</p>
    <p role="status">{busy?'Working…':message}</p>
    {data?.unsent>0&&<div role="status">
      <p>{data.unsent} access notification(s) awaiting email confirmation. Changes are already in effect. Check the verified Resend sender and retry after two minutes.</p>
      <button className="button secondary" disabled={busy} onClick={()=>run('retryNotices')}>Retry emails</button>
    </div>}
    {staffSandbox?<p>Staff management requires the live dashboard.</p>:!data?<button disabled={busy} onClick={()=>run('list')}>Refresh</button>:<>
      <h3>Roles</h3>
      <RoleEditor run={run} busy={busy}/>
      {data.roles.filter(r=>r.code.startsWith('custom:')).map(r=><RoleEditor key={r.code+r.title+r.permissions.join()} role={r} run={run} busy={busy}/>)}
      <h3>Add staff</h3>
      <form onSubmit={e=>{
        e.preventDefault()
        const form=e.currentTarget
        const values=Object.fromEntries(new FormData(form))
        const existing=data.people.find(p=>p.email?.toLowerCase()===values.email.trim().toLowerCase())
        if(existing?.status==='revoked')return restore(existing,values.role,form)
        if(window.confirm('Send a '+title(values.role)+' invitation to '+values.email+'? '+summary(values.role)))run('invite',values,form)
      }}>
        <fieldset disabled={busy}>
          <label>Full name<input name="name" required maxLength={80}/></label>
          <label>Email address<input name="email" type="email" required maxLength={254}/></label>
          <Role roles={data.roles}/>
          <button className="button">Send invitation</button>
        </fieldset>
      </form>
      <div className="row"><h3>Team</h3><button className="inline" disabled={busy} onClick={()=>run('list')}>Refresh</button></div>
      {team.map(p=><fieldset key={p.id} disabled={busy}>
        <strong>{p.name}</strong><div>{p.email}</div>
        <p>{title(p.role)} · {p.status}</p>
        {p.role!=='owner'&&<small>{summary(p.role)}</small>}

        {p.status==='invited'&&p.role!=='owner'&&<button className="button secondary" onClick={()=>{
          if(window.confirm('Send a new password setup link to '+p.email+'?'))run('resend',{id:p.id})
        }}>Send new setup link</button>}
        {p.role!=='owner'&&<>
          <Role roles={data.roles} value={p.role} onChange={e=>{
            const role=e.target.value
            if(window.confirm('Change '+p.name+' to '+title(role)+'? '+summary(role)+'. Removed permissions trigger an email.'))run('change',{role,id:p.id})
          }}/>
          <button className="danger" onClick={()=>window.confirm('Revoke access for '+p.email+' and notify them by email?')&&run('revoke',{id:p.id})}>Revoke access</button>
        </>}
      </fieldset>)}
      <details className="revokedStaff">
        <summary>Revoked access ({revoked.length})</summary>
        {!revoked.length&&<p>No revoked accounts.</p>}
        {revoked.map(p=><fieldset key={p.id} disabled={busy}>
          <strong>{p.name}</strong><div>{p.email}</div>
          <p>Previous role · {title(p.role)}</p>
          <form onSubmit={e=>{
            e.preventDefault()
            restore(p,new FormData(e.currentTarget).get('role'))
          }}>
            <Role roles={data.roles} initial={p.role}/>
            <button className="button">Restore access</button>
          </form>
          <button type="button" className="danger" onClick={()=>remove(p)}>Delete user permanently</button>
        </fieldset>)}
      </details>
      <details><summary>Recent activity</summary>
        {data.events.map(e=><p key={e.id}>{new Date(e.happened_at).toLocaleString()} · {e.action} · {identify(e.target)}
          {e.before_role&&' · '+title(e.before_role)}{e.after_role&&' → '+title(e.after_role)}<br/>
          {e.details?.after&&<div>{e.details.after.map(p=>capabilities[p]).join(' · ')}</div>}
          <small>{e.action==='migration'?'Initial setup':'By '+identify(e.actor)}</small></p>)}
      </details>
    </>}
  </section>
}

// Read the trusted Supabase invite redirect only on the dedicated callback.
// Remove the fragment before rendering any links or starting storefront requests.
export function consumeInvite(){
  const tokens=staffCallback(location.search,location.hash)
  if(tokens!==undefined)history.replaceState(null,'','/?staff=invite')
  return tokens
}
export function AcceptInvite({tokens}){
  const [busy,setBusy]=useState(false)
  const [error,show]=useState('')
  const [verified,setVerified]=useState(null)
  const [recipient,showRecipient]=useState(null)
  useEffect(()=>{
    if(!tokens?.access_token)return
    client.auth.getUser(tokens.access_token).then(({data,error})=>{
      if(error||!data.user?.email)show('Invitation expired. Contact the Owner.')
      else showRecipient(data.user)
    }).catch(()=>show('Unable to verify this invitation.'))
  },[tokens])
  async function submit(event){
    event.preventDefault()
    const values=new FormData(event.currentTarget)
    const password=values.get('password')
    if(password!==values.get('confirm'))return show('Passwords must match.')
    setBusy(true)
    try{
      if(!verified){
        const {user}=checked(tokens.token_hash?await client.auth.verifyOtp(tokens):await client.auth.setSession(tokens))
        if(!user||(!tokens.token_hash&&user.id!==recipient?.id))throw Error()
        setVerified(user.id)
      }else if(checked(await client.auth.getUser()).user.id!==verified){
        throw Error()
      }
      if(!checked(await client.rpc('pending_staff_invite')))throw Error()
      checked(await client.auth.updateUser({password}))
      await request('activate')
      location.replace('/#admin')
    }catch{show('Could not activate access. Check the invitation with the Owner.')}
    finally{setBusy(false)}
  }
  return <main className="admin wrap narrow"><h2>Set up staff access</h2>
    {!tokens?<p>This link is incomplete, expired or already used. Ask the Owner for a fresh invitation and open the newest email.</p>:
    <form onSubmit={submit}>
      {recipient&&<p>Continue only if {recipient.email} is your email address.</p>}
      <label>New password<input type="password" name="password" autoComplete="new-password" required minLength={12}/></label>
      <label>Repeat password<input type="password" name="confirm" autoComplete="new-password" required minLength={12}/></label>
      <button disabled={busy||!!tokens.access_token&&!recipient} className="button">Set password and sign in</button>
      <p role="alert">{error}</p>
    </form>}
  </main>
}

export {Maintenance} from './Maintenance'
