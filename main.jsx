import React, {useState, useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {ArrowRight, ArrowLeft, Search, Heart, ShoppingBag, Menu, X, Check, Plus, Minus, Sparkles} from 'lucide-react'
import {products as samples, limit} from './catalogue'
import './style.css'
import ProductAdmin from './ProductAdmin'
import {useCatalogue,usePhoto,configured} from './productStore'
import Finder from './Finder.jsx'
import {priceLabel} from './finder.js'
import {instagram,whatsapp,phone,call,caption} from './shopSettings'

function Photo({product:p}) {
  const photo=usePhoto(p.photo_path)
  if(p.photo_path) return photo?.src ? <img className="photo" src={photo.src} alt={p.name}/> :
    <div className="photo" style={{background:'var(--champagne)'}}>{photo?.error?'Photo unavailable':'Loading…'}</div>
  return p.image ? <img className="photo" src={p.image} alt={p.name}/> :
    <div className="photo" role="img" aria-label={p.name} style={{backgroundPosition:p.tile}}/>
}

function Brand(){
  return <a className="brand" href="#" aria-label="Hbee Collections home">
    <img src="/hbee-wordmark.svg" width="560" height="380" alt="Hbee Collections"/>
    <span>{caption}</span>
  </a>
}
function useStored(name, fallback){
  const [value,set] = useState(()=>JSON.parse(localStorage.getItem(name)) ?? fallback)
  useEffect(()=>localStorage.setItem(name,JSON.stringify(value)),[value])
  return [value,set]
}

function App(){
  const [route,go] = useState(location.hash.slice(1))
  const [page,id] = route.split('/')
  const {products,loading,error:catalogueError}=useCatalogue(samples,route)
  const categories=[...new Set(products.map(p=>p.category))]
  const findProduct=key=>products.find(p=>p.id===key)
  const [menu,setMenu] = useState(false)
  const [query,search] = useState('')
  const [cart,setCart] = useStored('hbee-cart',{})
  const [saved,save] = useStored('hbee-saved',[])
  const [receipt,confirm] = useStored('hbee-receipt',null)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  useEffect(()=>{
    function navigate(){
      go(location.hash.slice(1))
      setMenu(false)
      search('')
      setError('')
      window.scrollTo(0,0)
    }
    window.addEventListener('hashchange',navigate)
    return ()=>window.removeEventListener('hashchange',navigate)
  },[])
  const items = products.filter(p=>!configured && p.demo && cart[p.id]>0).map(p=>({id:p.id,qty:cart[p.id]}))
  const count = items.reduce((n,item)=>n+item.qty,0)
  function change(key,qty){
    sessionStorage.removeItem('attempt')
    setCart({...cart,[key]:qty})
  }
  async function submit(){
    setBusy(true)
    setError('')
    try{
      const key = sessionStorage.attempt || crypto.randomUUID()
      sessionStorage.attempt = key
      const response = await fetch('/api/test-order',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items,key})})
      if(!response.ok) throw Error()
      confirm(await response.json())
      setCart({})
      sessionStorage.removeItem('attempt')
      location.hash='confirmation'
    }catch{
      setError('Test order could not be confirmed. Check your bag and try again.')
    }finally{ setBusy(false) }
  }
  function favourite(p){
    const active = saved.includes(p.id)
    return <button className="icon fav" aria-label={'Save '+p.name} aria-pressed={active}
      onClick={()=>save(active?saved.filter(key=>key!==p.id):[...saved,p.id])}>
      <Heart fill={active?'currentColor':'none'}/></button>
  }
  function cards(list,enquire){
    return <div className="grid">{list.map(p=><article key={p.id}>
      <a href={'#product/'+p.id}><Photo product={p}/><h3>{p.name}</h3>
      <small>{p.demo?'Demo piece · ':''}{priceLabel(p)}</small>
      {enquire&&<p>{p.reason||p.description}</p>}</a>{favourite(p)}
      {enquire&&<button onClick={()=>enquire(p)}>Ask about this piece</button>}
    </article>)}</div>
  }
  if(page==='admin')return <><header style={{justifyContent:'center'}}><Brand/></header><ProductAdmin/></>
  function content(){
    if(loading)return <p className="wrap">Loading products…</p>
    if(catalogueError)return <p className="wrap" role="alert">Catalogue unavailable. Check the development project settings.</p>
    if(!products.length && (!page||page==='shop'))return <p className="wrap">No published products yet.</p>
    if(!page) return <>
      <section className="hero"><div>
        <h1>Jewellery for you,<br/><i>Queens.</i></h1>
        <a className="button" href="#shop">Shop the collection <ArrowRight size={19}/></a>
      </div></section>
      <section className="wrap">
        <div className="row"><h2>Shop by category</h2><a className="inline" href="#shop">Shop all <ArrowRight size={18}/></a></div>
        <div className="grid">{categories.map(c=><a key={c} className="category" href={'#shop/'+c}>
          <Photo product={products.find(p=>p.category===c)}/><span>{c} <ArrowRight size={20}/></span>
        </a>)}</div>
      </section>
    </>
    if(page==='saved') return <section className="wrap"><h2>Saved pieces</h2>
      {saved.some(findProduct)?cards(products.filter(p=>saved.includes(p.id))):<><p>Tap a heart in the shop to save a piece here.</p><a className="button" href="#shop">Explore the shop</a></>}</section>
    if(page==='shop'||page==='search'){
      const list = products.filter(p=>(!id||p.category===id) && (p.name+' '+p.category+' '+p.description).toLowerCase().includes(query.trim().toLowerCase()))
      return <section className="wrap" key={route}>
        <h2>{id||'Shop all'}</h2>
        <label className="search"><Search/><input type="search" placeholder="Search jewellery" aria-label="Search jewellery" autoFocus={page==='search'} value={query} onChange={e=>search(e.target.value)}/></label>
        <div className="filters">{['',...categories].map(c=><a className={(id||'')===c?'selected':''} key={c} href={c?'#shop/'+c:'#shop'}>{c||'All'}</a>)}</div>
        {list.length?cards(list):<><p>No matching pieces.</p><a href="#shop" onClick={()=>search('')}>Show all pieces →</a></>}
      </section>
    }
    const p = findProduct(id)
    if(page==='product' && !p)return <p className="wrap">Piece unavailable. <a href="#shop">Back to shop →</a></p>
    if(page==='product' && p) return <section className="wrap detail">
      <a className="inline" href="#shop"><ArrowLeft size={18}/> Back to shop</a>
      <div className="split"><Photo product={p}/><div>
        <small>{p.demo?'Demo piece · ':''}{p.category}</small><h2>{p.name}</h2>
        <p>{p.description}</p><p>{priceLabel(p)}</p>
        <div className="actions">{p.demo&&!configured?<button className="button" disabled={cart[id]>=limit} onClick={()=>{change(id,(cart[id]||0)+1);location.hash='bag'}}>
        {cart[id]>=limit?'Demo limit reached':'Add to bag'} <ShoppingBag size={19}/></button>:null}{favourite(p)}</div>
      </div></div></section>
    if(page==='confirmation' && receipt) return <section className="wrap narrow success">
      <Check size={40}/><h2>Test order confirmed</h2><strong>{receipt.reference}</strong>
      <p>Total quantity · {receipt.count}<br/>Payment · {receipt.payment}<br/>Delivery · {receipt.fulfilment}</p>
      <p>No money was taken. No order will be sent.</p><a className="button" href="#">Back home</a></section>
    const checkout = page==='checkout'
    return <section className="wrap narrow"><h2>{checkout?'Test checkout':'Your bag'}</h2>
      {!count?<p>Your bag is empty.</p>:<>
      {items.map(({id,qty})=><div className="item" key={id}><Photo product={findProduct(id)}/>
        <div><a href={'#product/'+id}>{findProduct(id).name}</a>
        {checkout?<p>Quantity · {qty}</p>:<div className="step">
          <button disabled={qty===1} aria-label="Decrease quantity" onClick={()=>change(id,qty-1)}><Minus size={16}/></button>{qty}
          <button disabled={qty>=limit} aria-label="Increase quantity" onClick={()=>change(id,qty+1)}><Plus size={16}/></button>
          <button className="remove" onClick={()=>change(id,0)}>Remove</button></div>}</div></div>)}
      <p>Total quantity · {count}</p>
      {checkout && <p>Simulated payment only. No charge, personal details or delivery.</p>}
      {error && <p role="alert">{error}</p>}
      <button className="button" disabled={busy} onClick={checkout?submit:()=>location.hash='checkout'}>{busy?'Confirming…':checkout?'Complete test order':'Test checkout'} <ArrowRight size={18}/></button>
      </>}
      <a className="back" href={checkout&&count?'#bag':'#shop'}>{checkout&&count?'Edit bag':'Continue shopping'}</a>
    </section>
  }
  return <>
    <div className="notice"><Sparkles size={14}/> Shop preview · Demo products & photos <Sparkles size={14}/></div>
    <header>
      <div className="mobile">
        <button className="icon" aria-label="Menu" aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button>
        <a className="icon" href="#search" aria-label="Search" onClick={()=>setMenu(false)}><Search/></a>
      </div>
      <Brand/>
      <nav className={menu?'open':''} onClick={()=>setMenu(false)}><a href="#shop">Shop all</a>{categories.map(c=><a href={'#shop/'+c} key={c}>{c}</a>)}</nav>
      <div className="tools" onClick={()=>setMenu(false)}>
        <a className="icon desktopSearch" href="#search" aria-label="Search"><Search/></a>
        <a className="icon" href="#saved" aria-label="Saved pieces"><Heart/></a>
        <a className="icon" href="#bag" aria-label={'Bag, '+count}><ShoppingBag/>{count>0&&<b>{count}</b>}</a>
      </div>
    </header>
    <Finder products={products} route={route} product={page==='product'?findProduct(id):null} cards={cards}/>
    <main>{content()}</main>
    <footer>
      <Brand/>
      <div className="support">
        <a href={instagram} target="_blank" rel="noreferrer">@hbeecollections ↗</a>
        {whatsapp&&<a href={whatsapp} target="_blank" rel="noreferrer">WhatsApp ↗</a>}
        <a href={call}>Call {phone}</a>
      </div>
    </footer>
  </>
}
createRoot(document.getElementById('root')).render(<App/>)
