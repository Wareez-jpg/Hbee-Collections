import React,{useState} from 'react'
import {Pencil} from 'lucide-react'
import {client,checked} from './productStore'
import {cleanName,greetingName} from './adminName'

export default function AdminWelcome({user,profile,onSave}){
  const name=profile.first?profile.name:greetingName(user)||profile.name||''
  const [editing,edit]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')

  async function save(event){
    event.preventDefault()
    if(busy)return
    const form=new FormData(event.currentTarget)
    const given_name=cleanName(form.get('first')),family_name=cleanName(form.get('last'))
    if(!given_name||!family_name)return setError('Enter your first and last name.')
    setBusy(true)
    setError('')
    try{
      onSave(checked(await client.rpc('set_staff_name',{given_name,family_name})))
      edit(false)
    }catch{
      setError('Your name could not be saved. Please try again.')
    }finally{setBusy(false)}
  }

  return <section className="adminWelcome">
    <div className="row">
      <div><small>{profile.title}</small><h1 aria-live="polite">{name?'Welcome, '+name:'Welcome'}</h1></div>
      {!editing&&<button onClick={()=>{setError('');edit(true)}}><Pencil size={15} aria-hidden="true"/>Edit name</button>}
    </div>
    {editing&&<form onSubmit={save}>
      <label>First name<input name="first" autoFocus defaultValue={profile.first||name.split(' ')[0]} required maxLength={39} autoComplete="given-name"/></label>
      <label>Last name<input name="last" defaultValue={profile.last||name.split(' ').slice(1).join(' ')} required maxLength={40} autoComplete="family-name"/></label>
      {error&&<p role="alert">{error}</p>}
      <div className="row">
        <button type="button" disabled={busy} onClick={()=>edit(false)}>Cancel</button>
        <button className="button" disabled={busy}>{busy?'Saving…':'Save name'}</button>
      </div>
    </form>}
  </section>
}
