import React,{useState} from 'react'
import {Pencil} from 'lucide-react'
import {client,checked} from './productStore'
import {cleanName,greetingName} from './adminName'

export default function AdminWelcome({user}){
  const name=greetingName(user)
  const [editing,edit]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')

  async function save(event){
    event.preventDefault()
    if(busy)return
    const value=cleanName(new FormData(event.currentTarget).get('name'))
    if(!value)return setError('Enter a name up to 40 characters without an email address.')
    setBusy(true)
    setError('')
    try{
      checked(await client.auth.updateUser({data:{hbee_name:value}}))
      edit(false)
    }catch{
      setError('Your name could not be saved. Please try again.')
    }finally{setBusy(false)}
  }

  return <section className="adminWelcome">
    <div className="row">
      <h1 aria-live="polite">{name?'Welcome, '+name:'Welcome'}</h1>
      {!editing&&<button onClick={()=>{setError('');edit(true)}}><Pencil size={15} aria-hidden="true"/>{name?'Edit name':'Add your name'}</button>}
    </div>
    {editing&&<form onSubmit={save}>
      <label>What should we call you?
        <input name="name" autoFocus defaultValue={name} required maxLength={40} autoComplete="given-name"/>
      </label>
      {error&&<p role="alert">{error}</p>}
      <div className="row">
        <button type="button" disabled={busy} onClick={()=>edit(false)}>Cancel</button>
        <button className="button" disabled={busy}>{busy?'Saving…':'Save name'}</button>
      </div>
    </form>}
  </section>
}
