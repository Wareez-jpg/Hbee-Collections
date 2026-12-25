import React,{useEffect,useState} from 'react'
import {client,checked} from './productStore'
import {useBusiness} from './BusinessSettings'
import {ArrowLeft,Plus} from 'lucide-react'
import './storePages.css'

export const pageNames={about:'About',contact:'Contact',faq:'FAQs',care:'Jewellery care',size:'Size guide'}

export function useStorePages(route){
  const [state,set]=useState({pages:{},loading:true})
  const privateRoute=/^(admin|track)(\/|$)/.test(route)
  const pageRoute=route.startsWith('info/')?route:''
  useEffect(()=>{
    if(privateRoute||!client){set({pages:{}});return}
    let request=0
    async function refresh(){
      const id=++request
      try{
        const pages=checked(await client.rpc('store_pages'))
        if(request===id)set({pages})
      }catch{if(request===id)set({pages:{},error:true})}
    }
    refresh()
    window.addEventListener('focus',refresh)
    return ()=>{request++;window.removeEventListener('focus',refresh)}
  },[privateRoute,pageRoute])
  return state
}

export function PageLinks({pages}){
  const visible=Object.keys(pageNames).filter(key=>pages[key])
  if(!visible.length)return null
  return <div className="pageLinks" role="group" aria-label="Customer information">
    {visible.map(key=><a key={key} href={'#info/'+key}>{pages[key].title}</a>)}
  </div>
}

function ContactDetails(){
  const {phone,call,whatsapp,email,instagram,handle,hours,locationText}=useBusiness()
  return <div className="contactDetails">
    {whatsapp&&<a href={whatsapp} target="_blank" rel="noreferrer">Chat on WhatsApp ↗</a>}
    {phone&&<a href={call}>Call {phone}</a>}
    {email&&<a href={'mailto:'+email}>{email}</a>}
    {handle&&<a href={instagram} target="_blank" rel="noreferrer">@{handle} ↗</a>}
    {hours&&<p>{hours}</p>}
    {locationText&&<p>{locationText}</p>}
  </div>
}

export function PageBody({slug,doc}){
  return <div className="pageBody">
    <h2>{doc.title}</h2>
    {doc.intro&&<p className="pageIntro">{doc.intro}</p>}
    {slug==='contact'&&<ContactDetails/>}
    {doc.sections.map(({heading,text},i)=>slug==='faq'?
      <details key={i}><summary>{heading}<Plus size={18}/></summary><p>{text}</p></details>:
      <section key={i}><h3>{heading}</h3><p>{text}</p></section>)}
  </div>
}

export function StorePage({slug,state}){
  const doc=Object.hasOwn(pageNames,slug)&&state.pages[slug]
  return <section className="wrap information">
    <a href="#shop" className="inline"><ArrowLeft size={16}/> Back to shop</a>
    {doc?<PageBody slug={slug} doc={doc}/>:<p role="status">{state.loading?'Loading page…':state.error?
      'We couldn’t load this page. Please refresh to try again.':'This page is not currently available.'}</p>}
    {doc&&slug!=='contact'&&state.pages.contact&&<a className="button" href="#info/contact">{state.pages.contact.title}</a>}
  </section>
}
