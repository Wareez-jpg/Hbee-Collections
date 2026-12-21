import React,{useEffect,useState} from 'react'
import {ArrowDown,ArrowUp,ArrowRight} from 'lucide-react'
import {client,checked,catalogueRows} from './productStore'
import {collections} from './collections'
import {shopPieces} from './storefront'
import {homeSections} from './homeSections'

export function HomeDisplay({products,cards,children}){
  const [display,setDisplay]=useState(null)
  useEffect(()=>{
    if(!client)return
    let active=true
    async function load(){
      const {data,error}=await client.rpc('shop_display')
      if(active)setDisplay(error?null:data)
    }
    load()
    const timer=setInterval(load,60000)
    window.addEventListener('focus',load)
    return ()=>{active=false;clearInterval(timer);window.removeEventListener('focus',load)}
  },[])
  const {featured,latest}=homeSections(products,display||{featured:[],arrivals:0})
  return <>
    {display?.banners.map(b=><a key={b.id} className="promotion" href={collections.some(g=>g.id===b.target)?'#shop/'+b.target:'#shop'}>
      <span>{b.text}</span><ArrowRight size={17}/>
    </a>)}
    <React.Fragment key="slideshow">{children}</React.Fragment>
    {[['Featured products',featured],['New arrivals',latest]].map(([title,list])=>list.length>0&&
      <section className="wrap" key={title}>
        <div className="row"><h2>{title}</h2><a className="inline" href="#shop">Shop all <ArrowRight size={18}/></a></div>
        {cards(list)}
      </section>)}
  </>
}

export function DisplayEditor(){
  const [draft,set]=useState(null)
  const [products,list]=useState([])
  const [status,show]=useState('Loading…')
  const [busy,saving]=useState(false)
  const [attempt,retry]=useState(0)
  useEffect(()=>{
    let active=true
    Promise.all([client.from('home_displays').select('*').eq('id',1).single().then(checked),catalogueRows(true)])
      .then(([data,rows])=>{
        if(!active)return
        list(rows)
        set(data)
        show('')
      }).catch(()=>{if(active)show('Could not load homepage settings. Check the connection and database migration.')})
    return ()=>{active=false}
  },[attempt])
  function reload(){set(null);show('Loading…');retry(n=>n+1)}
  const back=<a className="inline" href="#admin">← Dashboard</a>
  if(!draft)return <section>{back}<p role="status">{status}</p>
    {status!=='Loading…'&&<button className="button" onClick={reload}>Retry</button>}</section>
  const {featured,arrivals,banners}=draft
  const available=shopPieces(products)
  const choices=available.filter(p=>!featured.includes(p.id))
  const label=p=>p.name+(p.product_code?' · '+p.product_code:'')
  function change(fields){set({...draft,...fields});show('')}
  function updateBanner(id,fields){change({banners:banners.map(b=>b.id===id?{...b,...fields}:b)})}
  function move(index,step){
    const next=[...featured]
    const [id]=next.splice(index,1)
    next.splice(index+step,0,id)
    change({featured:next})
  }
  async function save(event){
    event.preventDefault()
    if(banners.some(b=>!b.text.trim()))return show('Add a message to each banner.')
    if(banners.some(b=>b.start&&b.end&&b.end<=b.start))return show('Each banner must end after it starts.')
    saving(true)
    show('')
    try{
      const saved=checked(await client.from('home_displays').update({
        featured,arrivals,banners,revision:crypto.randomUUID()
      }).eq('id',1).eq('revision',draft.revision).select().single())
      set(saved)
      show('Homepage saved.')
    }catch{show('Unable to save. Check your connection or reload if another admin made changes.')}
    finally{saving(false)}
  }
  return <form className="displayEditor" onSubmit={save}>
    {back}<h2>Homepage</h2>
    <fieldset disabled={busy}>
      <h3>Featured products</h3>
      <p>Choose up to 12 pieces. Unavailable pieces stay hidden until they return to stock.</p>
      {featured.map((id,i)=>{
        const p=products.find(p=>p.id===id)
        const name=p?label(p):'Unavailable product'
        return <div key={id} className="pick">
          <span>{name}{!available.includes(p)&&<small>Hidden</small>}</span>
          <button type="button" disabled={!i} aria-label={'Move '+name+' up'} onClick={()=>move(i,-1)}><ArrowUp size={18}/></button>
          <button type="button" disabled={i===featured.length-1} aria-label={'Move '+name+' down'} onClick={()=>move(i,1)}><ArrowDown size={18}/></button>
          <button type="button" onClick={()=>change({featured:featured.filter(key=>key!==id)})}>Remove</button>
        </div>
      })}
      {featured.length<12&&<label>Add a featured piece
        <select value="" disabled={!choices.length} onChange={e=>change({featured:[...featured,e.target.value]})}>
          <option value="" disabled>{choices.length?'Choose a product':'No more published pieces'}</option>
          {choices.map(p=><option key={p.id} value={p.id}>{label(p)}</option>)}
        </select>
      </label>}
      <h3>New arrivals</h3>
      <p>Show the most recently published pieces, skipping featured products and unavailable stock.</p>
      <label>Number of pieces<select value={arrivals} onChange={e=>change({arrivals:Number(e.target.value)})}>
        {[0,4,8,12].map(n=><option key={n} value={n}>{n||'Hide section'}</option>)}
      </select></label>
      <h3>Promotional banners</h3>
      <p>Messages appear above the slideshow. Use Nigeria time (WAT). Leave dates blank to run continuously while enabled.</p>
      {banners.map((b,i)=>{
        const patch=fields=>updateBanner(b.id,fields)
        return <div key={b.id} className="bannerEdit">
          <div className="promotion">{b.text||'Banner '+(i+1)}</div>
          <label>Message<input maxLength={120} required value={b.text} onChange={e=>patch({text:e.target.value})}/></label>
          <label>Link to<select value={b.target} onChange={e=>patch({target:e.target.value})}>
            <option value="">Shop all</option>{collections.map(g=><option key={g.id} value={g.id}>{g.title}</option>)}
          </select></label>
          <label>Starts (optional)<input type="datetime-local" value={b.start} onChange={e=>patch({start:e.target.value})}/></label>
          <label>Ends (optional)<input type="datetime-local" value={b.end} onChange={e=>patch({end:e.target.value})}/></label>
          <div className="row"><label className="toggle"><input type="checkbox" checked={b.enabled} onChange={e=>patch({enabled:e.target.checked})}/> Enabled</label>
            <button type="button" onClick={()=>change({banners:banners.filter(x=>x.id!==b.id)})}>Remove banner</button></div>
        </div>
      })}
      {banners.length<6&&<button type="button" className="galleryLink" onClick={()=>change({banners:[...banners,{id:crypto.randomUUID(),text:'',target:'',start:'',end:'',enabled:false}]})}>+ Add banner</button>}
      <button className="button">{busy?'Saving…':'Save homepage'}</button>
    </fieldset>
    <p role="status">{status}</p>
    {status==='Homepage saved.'&&<a className="inline" href="#">View homepage →</a>}
    {status.startsWith('Unable')&&<button type="button" className="inline" onClick={reload}>Discard edits and reload</button>}
  </form>
}
