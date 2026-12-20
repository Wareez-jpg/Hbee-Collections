import React,{createContext,useContext,useEffect,useState} from 'react'
import {client,checked} from './productStore'
import {phone,caption,approvedWhatsApp} from './shopSettings'

const defaults={name:'Hbee Collections',caption,phone,chat:'+'+approvedWhatsApp,handle:'hbeecollections',threshold:2}
const Business=createContext(null)
export const useBusiness=()=>useContext(Business)

export function BusinessProvider({children}){
  const [settings,setSettings]=useState(null)
  const [attempt,retry]=useState(0)
  useEffect(()=>{
    if(!client)return
    let active=true
    client.from('business_settings').select('*').eq('id',1).single().then(({data,error})=>{
      if(active)setSettings(error?false:data)
    })
    return ()=>{active=false}
  },[attempt])
  const current=settings||defaults
  const value={...current,settings,setSettings,reload:()=>{setSettings(null);retry(n=>n+1)},
    locationText:current.location,
    instagram:'https://www.instagram.com/'+current.handle+'/',
    instagramChat:'https://ig.me/m/'+current.handle,
    call:'tel:'+current.phone.replaceAll(' ',''),
    whatsapp:'https://wa.me/'+current.chat.slice(1)}
  return <Business.Provider value={value}>{children}</Business.Provider>
}

function Editor({initial}){
  const {setSettings,reload}=useBusiness()
  const [busy,setBusy]=useState(false)
  const [message,show]=useState('')
  const [failed,fail]=useState(false)
  async function save(event){
    event.preventDefault()
    const data=Object.fromEntries(new FormData(event.currentTarget))
    for(const key in data)data[key]=data[key].trim()
    for(const key of ['phone','chat']){
      data[key]=data[key].replace(/[ ()-]/g,'')
      if(!/^\+[1-9]\d{6,14}$/.test(data[key]))return show('Include the country code for both numbers, for example +234.')
    }
    if(data.email&&!/^[a-zA-Z0-9_.+%-]+@[a-zA-Z0-9.-]+[.][a-zA-Z]{2,}$/.test(data.email))return show('Enter a complete email address or leave it blank.')
    if(!data.name||!data.caption)return show('Enter a business name and tagline.')
    data.threshold=Number(data.threshold)
    setBusy(true)
    show('')
    try{
      const saved=checked(await client.from('business_settings').update({...data,revision:crypto.randomUUID()})
        .eq('id',1).eq('revision',initial.revision).select().single())
      setSettings(saved)
      fail(false)
      show('Settings saved. Your storefront has been updated.')
    }catch{
      fail(true)
      show('Could not save. Check your connection and details. Another admin may have updated these settings.')
    }finally{setBusy(false)}
  }
  const field=(name,label,props={})=><label>{label}
    <input name={name} defaultValue={initial[name]} {...props}/>
  </label>
  const number={type:'tel',required:true,maxLength:25,placeholder:'+234…'}
  return <form onSubmit={save} onChange={()=>show('')}>
    <fieldset disabled={busy}>
      <h3>Storefront</h3>
      <p>These details are public. Leave optional fields blank to hide them.</p>
      {field('name','Business name',{required:true,maxLength:80})}
      {field('caption','Tagline',{required:true,maxLength:100})}
      <label>About the business (optional)
        <textarea name="description" rows={4} maxLength={400} defaultValue={initial.description}/>
      </label>
      <h3>Contact details</h3>
      <small>Include the country code, starting with +.</small>
      {field('phone','Telephone',number)}
      {field('chat','WhatsApp',number)}
      {field('handle','Instagram username without @',{required:true,maxLength:30,pattern:'[a-zA-Z0-9_][a-zA-Z0-9_.]{0,29}'})}
      {field('email','Public email (optional)',{type:'email',maxLength:254})}
      <small>Order notification recipients stay unchanged.</small>
      {field('location','Business location (optional)',{maxLength:150})}
      {field('hours','Opening hours (optional)',{maxLength:150})}
      <h3>Inventory</h3>
      {field('threshold','Low-stock warning level',{type:'number',required:true,min:1,max:999})}
      <p>Highlight pieces with this many units or fewer in the dashboard. This does not send emails.</p>
      <button className="button">{busy?'Saving…':'Save settings'}</button>
      {failed&&<button type="button" className="galleryLink" onClick={reload}>Discard edits and reload</button>}
    </fieldset>
    <p role="status">{message}</p>
  </form>
}

export default function BusinessSettings(){
  const {settings,reload}=useBusiness()
  return <section>
    <a className="inline" href="#admin">← Dashboard</a>
    <h2>Business settings</h2>
    {settings?<Editor initial={settings}/>:settings===null?<p>Loading settings…</p>:
      <><p role="alert">Settings unavailable. Check the connection and database migration.</p>
        <button className="button" onClick={reload}>Try again</button></>}
  </section>
}
