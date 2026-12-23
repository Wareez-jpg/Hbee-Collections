import React,{useEffect,useState,useId} from 'react'
import {Eye,EyeOff,ShieldCheck} from 'lucide-react'
import {client,checked,staffSandbox} from './productStore'
import {useBusiness} from './BusinessSettings'

export function PasswordField({label,name='password',current=false}){
  const [visible,set]=useState(false)
  const id=useId()
  const Icon=visible?EyeOff:Eye
  return <div className="passwordField">
    <label htmlFor={id}>{label}</label>
    <input id={id} name={name} type={visible?'text':'password'} required minLength={current?undefined:12}
      autoComplete={current?'current-password':'new-password'}/>
    <button type="button" onClick={()=>set(!visible)} aria-controls={id}
      aria-label={(visible?'Hide ':'Show ')+label.toLowerCase()}><Icon size={20} aria-hidden="true"/></button>
  </div>
}

function VerifyCode({factors,onVerified}){
  const [busy,setBusy]=useState(false)
  const [error,show]=useState('')
  async function submit(e){
    e.preventDefault()
    if(busy)return
    const form=e.currentTarget
    const values=new FormData(form)
    setBusy(true)
    show('')
    try{
      checked(await client.auth.mfa.challengeAndVerify({factorId:values.get('factor'),code:values.get('code')}))
      onVerified()
    }catch{
      form.elements.code.value=''
      show('Could not verify. Check your phone clock and try the next code.')
    }finally{setBusy(false)}
  }
  return <form onSubmit={submit}>
    {factors.length===1?<input type="hidden" name="factor" value={factors[0].id}/>:
      <label>Authenticator<select name="factor">{factors.map((f,i)=><option key={f.id} value={f.id}>{f.friendly_name||'Device '+(i+1)}</option>)}</select></label>}
    <label>6-digit authenticator code<input name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required/></label>
    {error&&<p role="alert">{error}</p>}
    <button className="button" disabled={busy}>{busy?'Checking…':'Verify code'}</button>
  </form>
}

export function Challenge(){
  const [factors,set]=useState(null)
  useEffect(()=>{
    let active=true
    client.auth.mfa.listFactors().then(({data,error})=>{
      if(active)set(error?[]:data.totp)
    }).catch(()=>{if(active)set([])})
    return ()=>{active=false}
  },[])
  return <section><h2>Verify your sign-in</h2>
    <p>Open your authenticator app and enter the current code.</p>
    {!factors?<p>Checking authenticators…</p>:factors.length?
      <VerifyCode factors={factors} onVerified={()=>location.reload()}/>:
      <p role="alert">No available authenticator. Sign out and try again or contact the store administrator.</p>}
  </section>
}

function SecuritySettings({user}){
  const {settings}=useBusiness()
  const [sessions,setSessions]=useState(null)
  const [factors,setFactors]=useState(null)
  const [pending,setPending]=useState(null)
  const [busy,setBusy]=useState(false)
  const [message,show]=useState('')
  const readonly=staffSandbox||Boolean(import.meta.env.VITE_LOCAL_SESSION)
  async function refresh(){
    const rows=checked(await client.rpc('my_staff_sessions'))
    if(!rows?.some(s=>s.here))throw Error()
    setSessions(rows)
    if(!import.meta.env.VITE_LOCAL_SESSION) setFactors(checked(await client.auth.mfa.listFactors()).totp)
  }
  async function run(job){
    if(busy)return
    setBusy(true)
    show('')
    try{await job()}
    catch{show('Action could not be confirmed. Refresh and check your security settings.')}
    finally{setBusy(false)}
  }
  useEffect(()=>{run(refresh)},[])
  async function enroll(){
    const result=checked(await client.auth.mfa.enroll({factorType:'totp',issuer:settings?.name||'Staff',
      friendlyName:'Authenticator '+new Date().toISOString()}))
    setPending(result)
  }
  async function cancel(){
    const id=pending.id
    setPending(null)
    checked(await client.auth.mfa.unenroll({factorId:id}))
  }
  async function signOut(scope){
    if(!window.confirm(scope==='others'?'Sign out all other sessions?':'Sign out everywhere, including this device?'))return
    checked(await client.auth.signOut({scope}))
    if(scope==='others'){await refresh();show('Other sessions signed out.')}
  }
  return <div className="securityBody">
    <div role="status">{busy?'Checking…':message}</div>
    {factors&&<section>
      <h3>Two-factor authentication</h3>
      <p>{factors.length?'On · Authenticator required at sign-in.':'Off · Add a code from an authenticator app to your password.'}</p>
      {!readonly&&!pending&&<button className="button secondary" disabled={busy} onClick={()=>run(enroll)}>
        {factors.length?'Add backup authenticator':'Set up authenticator'}
      </button>}
      {pending&&<div className="enroll">
        <p>Scan this code for {user.email} in your authenticator app. Keep it private. Losing access to all authenticators can lock you out.</p>
        <img src={pending.totp.qr_code} alt="Scan with your authenticator app"/>
        <details><summary>Enter a setup key instead</summary><code>{pending.totp.secret}</code></details>
        <VerifyCode factors={[pending]} onVerified={()=>{setPending(null);run(async()=>{await refresh();show('Authenticator verified.')})}}/>
        <button className="inline" disabled={busy} onClick={()=>run(cancel)}>Cancel setup</button>
      </div>}
      {factors.map((f,i)=><div key={f.id} className="securityFactor">
        <span>Authenticator {i+1} · {new Date(f.created_at).toLocaleDateString()}</span>
        {!readonly&&<button className="danger" disabled={busy} onClick={()=>{
          if(window.confirm(factors.length===1?'Turn off two-factor authentication? Your password alone will allow sign-in.':'Remove this authenticator?'))run(async()=>{
            checked(await client.auth.mfa.unenroll({factorId:f.id}))
            checked(await client.auth.refreshSession())
            await refresh()
          })
        }}>{factors.length===1?'Turn off':'Remove'}</button>}
      </div>)}
    </section>}
    <section><h3>Signed-in sessions</h3>
      {sessions?.map((s,i)=><p key={i}>{s.here?'This session':'Other session'} · {new Date(s.started).toLocaleString()}</p>)}
      <button className="inline" disabled={busy} onClick={()=>run(refresh)}>Refresh sessions</button>
      {!readonly&&sessions&&<>
        {sessions.length>1&&<button className="button secondary" disabled={busy} onClick={()=>run(()=>signOut('others'))}>Sign out other sessions</button>}
        <button className="danger" disabled={busy} onClick={()=>run(()=>signOut('global'))}>Sign out everywhere</button>
      </>}
    </section>
    {readonly&&<p>Use the live dashboard to change account security.</p>}
  </div>
}

export default function AccountSecurity({user}){
  const [open,set]=useState(false)
  return <details className="accountSecurity" onToggle={e=>set(e.currentTarget.open)}>
    <summary><ShieldCheck aria-hidden="true" size={20}/>Account security</summary>
    {open&&<SecuritySettings user={user}/>}
  </details>
}
