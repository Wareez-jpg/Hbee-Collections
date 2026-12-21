import {inviteFromFragment} from './invite'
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

function Role({value,onChange}){
  return <label>Role<select name="role" value={value} onChange={onChange}>
    <option value="sales">Sales Manager</option><option value="developer">Developer</option>
  </select></label>
}

export default function Staff(){
  const [data,setData]=useState(null)
  const [message,show]=useState('')
  const [busy,setBusy]=useState(false)
  async function run(action,values,form){
    setBusy(true)
    show('')
    try{
      if(action!=='list'){
        await request(action,values)
        form?.reset()
      }
      setData(await request('list'))
      show(({invite:'Invitation sent. Access starts after password setup.',change:'Role updated.',revoke:'Access revoked.'})[action]||'')
    }catch(error){setData(null);show(error.message)}
    finally{setBusy(false)}
  }
  useEffect(()=>{run('list')},[])
  const identify=id=>data.people.find(p=>p.id===id)?.email||id
  return <section className="staffPanel">
    <a className="inline" href="#admin">← Dashboard</a>
    <h2>Staff &amp; Permissions</h2>
    <p>Sales Managers handle products and orders. Developers can check technical status only.</p>
    <p role="status">{busy?'Working…':message}</p>
    {!data?<button disabled={busy} onClick={()=>run('list')}>Refresh</button>:<>
      {staffSandbox?<p>Test accounts only. Email invitations are disabled in this preview.</p>:<form onSubmit={e=>{
        e.preventDefault()
        const form=e.currentTarget
        const values=Object.fromEntries(new FormData(form))
        if(window.confirm('Send a '+labels[values.role]+' invitation to '+values.email+'?'))run('invite',values,form)
      }}>
        <fieldset disabled={busy}>
          <label>Full name<input name="name" required maxLength={80}/></label>
          <label>Email address<input name="email" type="email" required maxLength={254}/></label>
          <Role/>
          <button className="button">Send invitation</button>
        </fieldset>
      </form>}
      <div className="row"><h3>Team</h3><button className="inline" disabled={busy} onClick={()=>run('list')}>Refresh</button></div>
      {data.people.map(p=><fieldset key={p.id} disabled={busy}>
        <strong>{p.name}</strong><div>{p.email}</div>
        <p>{labels[p.role]} · {p.status}</p>
        {p.role!=='owner'&&p.status!=='revoked'&&<>
          <Role value={p.role} onChange={e=>{
            const role=e.target.value
            if(window.confirm('Change '+p.name+' to '+labels[role]+'?'))run('change',{role,id:p.id})
          }}/>
          <button className="danger" onClick={()=>window.confirm('Revoke access for '+p.email+'?')&&run('revoke',{id:p.id})}>Revoke access</button>
        </>}
      </fieldset>)}
      <details><summary>Recent activity</summary>
        {data.events.map(e=><p key={e.id}>{new Date(e.happened_at).toLocaleString()} · {e.action} · {identify(e.target)}
          {e.before_role&&' · '+labels[e.before_role]}{e.after_role&&' → '+labels[e.after_role]}<br/>
          <small>{e.action==='migration'?'Initial setup':'By '+identify(e.actor)}</small></p>)}
      </details>
    </>}
  </section>
}

// Read the trusted Supabase invite redirect only on the dedicated callback.
// Remove the fragment before rendering any links or starting storefront requests.
export function consumeInvite(){
  const tokens=inviteFromFragment(location.hash)
  history.replaceState(null,'','/?staff=invite')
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
    {!tokens?<p>Invitation unavailable or expired. Contact the Owner.</p>:
    <form onSubmit={submit}>
      {recipient&&<p>Continue only if {recipient.email} is your email address.</p>}
      <label>New password<input type="password" name="password" autoComplete="new-password" required minLength={12}/></label>
      <label>Repeat password<input type="password" name="confirm" autoComplete="new-password" required minLength={12}/></label>
      <button disabled={busy||!!tokens.access_token&&!recipient} className="button">Set password and sign in</button>
      <p role="alert">{error}</p>
    </form>}
  </main>
}

export function Maintenance(){
  const [result,setResult]=useState('Checking…')
  async function check(){
    try{
      if(checked(await client.rpc('my_staff_role'))!=='developer')throw Error()
      checked(await client.from('business_settings').select('id').eq('id',1).single())
      setResult('Authentication and public database connection working.')
    }catch{setResult('Check access and database connection.')}
  }
  useEffect(()=>{check()},[])
  return <section><h2>Technical status</h2><p role="status">{result}</p>
    <button className="button" onClick={check}>Run check</button></section>
}
