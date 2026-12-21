import {matchReason} from './attributes'
import React,{useState,useRef,useEffect} from 'react'
import {Sparkles,ArrowRight,ArrowUp,X,Gift,Sun,PartyPopper,MessageCircle,ChevronRight} from 'lucide-react'
import {quickOptions,currency} from './shopSettings'
import {respond} from './finder'
import './finder.css'

const icons={gift:Gift,everyday:Sun,occasion:PartyPopper,contact:MessageCircle}

import {useBusiness} from './BusinessSettings'
function Enquiry({topic,product,back}){
  const {name,instagramChat,whatsapp,phone,call}=useBusiness()
  const subject=product?' about '+product.name:''
  const messages={
    order:'Could you help me with my order',
    custom:'Could we discuss a custom piece',
    question:'Could you help me with a jewellery enquiry'
  }
  const [draft,edit]=useState('Hi '+name+'! '+messages[topic]+subject+'?')
  return <div className="enquiry">
    <h3>Contact {name}</h3>
    {whatsapp&&<>
      <label>WhatsApp message<textarea rows="4" value={draft} onChange={e=>edit(e.target.value)}/></label>
      <p>Review your message before sending. Leave out payment details.</p>
      <a className="button" href={whatsapp+"?text="+encodeURIComponent(draft.trim())} target="_blank" rel="noreferrer">Chat on WhatsApp ↗</a>
    </>}
    <a href={instagramChat} target="_blank" rel="noreferrer">Message {name} on Instagram ↗</a>
    <a href={call}>Call {phone}</a>
    <button onClick={back}>← Back to finder</button>
  </div>
}

export default function Finder({cards,products,product,route}){
  const {name}=useBusiness()
  const modal=useRef(null)
  const body=useRef(null)
  const [result,setResult]=useState(null)
  const [contact,setContact]=useState(null)
  const [input,type]=useState('')
  const [requests,setRequests]=useState([])
  const single=result?.items?.length===1?result.items[0]:product
  function enquire(piece=single,topic='question'){setContact({product:piece,topic})}
  function ask(value,label=value,state=result?.state){
    if(!value.trim()) return
    const reply=respond(value,state,products)
    type('')
    if(reply.topic) return enquire(reply.topic==='order'?null:single,reply.topic)
    setRequests(old=>[...old,label].slice(-3))
    setResult(reply)
  }
  function reset(){setRequests([]);setResult(null);type('');setContact(null)}
  useEffect(()=>{modal.current.close();reset()},[route])
  useEffect(()=>{body.current.scrollTop=0},[result,contact])
  const state=result?.state
  return <>
    <button className="launch" onClick={()=>modal.current.showModal()}><Sparkles size={17}/> Find your jewellery <ArrowRight size={17}/></button>
    <dialog className="finder" ref={modal} aria-labelledby="finderTitle" onClick={e=>{if(e.target===modal.current) modal.current.close()}}>
      <div className="finderTop"><Sparkles size={19}/><h2 id="finderTitle">Find your jewellery</h2>
        <button className="icon" aria-label="Close finder" onClick={()=>modal.current.close()}><X/></button></div>
      <div className="finderBody" ref={body} onClick={e=>{if(e.target.closest('article a')) modal.current.close()}}>
        {contact?<Enquiry {...contact} back={()=>setContact(null)}/>:!result?<>
          <h3>What are you shopping for?</h3>
          <p>Choose a starting point or describe your style and budget{currency?' in '+currency:''}.</p>
          {quickOptions.map(({label,intent})=>{
            const Icon=icons[intent]||Sparkles
            return <button key={label} className="option" onClick={()=>ask(intent,label)}><Icon size={20}/>{label}<ChevronRight size={17}/></button>
          })}
        </>:<>
          <div className="request">{requests.join(' · ')}</div>
          <p role="status">{result.message}</p>
          {result.choices?.map(choice=><button className="choice" key={choice} onClick={()=>ask(choice)}>{choice}</button>)}
          {result.items?.length>0&&cards(result.items.map(p=>({...p,reason:matchReason(p,state)})),enquire)}
          {result.items?.length===0&&<>
            {state.named?<button className="choice" onClick={()=>ask('show all','Other pieces',{...state,named:null,keyword:null})}>Other pieces</button>:
              state.purity?<button className="choice" onClick={()=>ask('show all','Any karat',{...state,purity:null})}>Any karat</button>:
              state.limit?<button className="choice" onClick={()=>ask('remove budget','Remove budget')}>Remove budget</button>:
              state.style?<button className="choice" onClick={()=>ask('any style','Any style',{...state,style:null})}>Any style</button>:
              state.purpose?<button className="choice" onClick={()=>ask('show all','Any occasion',{...state,purpose:null,event:null})}>Any occasion</button>:
              <button className="choice" onClick={()=>ask('show all','Any piece',{...state,category:null,keyword:null,named:null,gold:null,silver:null})}>Any piece</button>}
            <p>Try changing one preference or contact {name}.</p>
          </>}
        </>}
      </div>
      {!contact&&<div className="finderBottom">
        {result&&<div><button onClick={reset}>Start over</button><button onClick={()=>enquire()}>Contact {name} ↗</button></div>}
        <form onSubmit={e=>{e.preventDefault();ask(input)}}>
          <input aria-label="Describe your jewellery" placeholder="Try “a simple wedding necklace”" maxLength={240} value={input} onChange={e=>type(e.target.value)}/>
          <button disabled={!input.trim()} aria-label="Find pieces"><ArrowUp size={21}/></button>
        </form>
      </div>}
    </dialog>
  </>
}
