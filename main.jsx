import {AcceptInvite,consumeInvite} from './Staff'
import {canAddToBag as eligible} from './storefront'
import {practising,switchPractice} from './practice'
import Tracking from './Tracking'
import ShopMenu from './ShopMenu'
import PhotoSearch from './PhotoSearch'
import {PageLinks,StorePage,useStorePages} from './StorePages'
import {HomeDisplay} from './HomeDisplay'
import Hero from './Hero'
import {collections,section,shopLink,groupFor} from './collections'
import React, {useState, useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {ShoppingBag, ArrowRight, ArrowLeft, Search, Heart, Menu, X, Plus, Minus, Moon, Sun,Camera,Ruler,MessageCircle} from 'lucide-react'
import {Checkout,money} from './Orders'
import './style.css'
import ProductAdmin from './ProductAdmin'
import {useCatalogue,usePhoto} from './productStore'
import Finder from './Finder.jsx'
import {priceLabel} from './finder.js'
import {BusinessProvider,useBusiness} from './BusinessSettings'

function ProductPhotos({piece}){
  const [index,show]=useState(0)
  const paths=[piece.photo_path,...(piece.angle_paths||[])]
  if(paths.length===1)return <Photo product={piece}/>
  return <div>
    <Photo product={{...piece,photo_path:paths[index]||paths[0]}}/>
    <div className="angleList">{paths.map((path,i)=><button key={path} aria-label={'View photo '+(i+1)}
      aria-pressed={index===i} onClick={()=>show(i)}><Photo product={{...piece,photo_path:path}}/></button>)}</div>
  </div>
}

function Photo({product:p}) {
  const photo=usePhoto(p.photo_path)
  if(photo?.error)return <div className="photo unavailable" aria-label="Photo unavailable"/>
  return photo?.src ? <img className="photo" data-cover={p.photo_path} src={photo.src} alt={p.name}/> :
    <div className="photo pending" aria-hidden="true"/>
}

function CollectionGuide({group,category}){
  const {name,whatsapp,instagram}=useBusiness()
  const groups=group?[group]:collections
  return <section className="collectionGuide">
    {!category&&<div className="ranges">{groups.map(g=><div key={g.id}>
      <h3>{g.title}</h3>
      <p>{g.categories.join(' · ')}</p>
    </div>)}</div>}
    <p>Looking for a particular piece? Ask {name} about current availability.</p>
    <a className="button" href={whatsapp||instagram} target="_blank" rel="noreferrer">Contact {name} <ArrowRight size={17}/></a>
  </section>
}

function Brand(){
  const {caption,name,art}=useBusiness()
  const [broken,setBroken]=useState(null)
  return <a className="brand" href="#" aria-label={name+" home"}>
    {art.logo&&broken!==art.logo?<img src={art.logo} onError={()=>setBroken(art.logo)} alt={name}/>:<strong>{name}</strong>}
    <span>{caption}</span>
  </a>
}
function useStored(name, fallback){
  const [value,set] = useState(()=>JSON.parse(localStorage.getItem(name)) ?? fallback)
  useEffect(()=>localStorage.setItem(name,JSON.stringify(value)),[value])
  return [value,set]
}

function ThemeSwitch(){
  const [dark,setDark]=useState(()=>document.documentElement.dataset.theme==='dark')
  const label=dark?'Switch to light mode':'Switch to dark mode'
  function toggle(){
    const theme=dark?'light':'dark'
    document.documentElement.dataset.theme=theme
    try{localStorage.setItem('hbee-theme',theme)}catch{}
    setDark(!dark)
  }
  return <button className="themeSwitch" aria-label={label} title={label} onClick={toggle}>
    {dark?<Sun size={19}/>:<Moon size={18}/>}
  </button>
}

function App(){
  const {instagram,handle,whatsapp,phone,call,email,hours,locationText,name,description}=useBusiness()
  const [route,go] = useState(location.hash.slice(1))
  const [page,id] = route.split('/')
  const info=useStorePages(route)
  const {products,loading,error:catalogueError}=useCatalogue([],route)
  const categories=[...new Set(products.map(p=>p.category))]
  const findProduct=key=>products.find(p=>p.id===key)
  const [menu,setMenu] = useState(false)
  const [query,search] = useState('')
  const [cart,setCart] = useStored(practising?'practice-cart':'hbee-cart',{})
  const [saved,save] = useStored(practising?'practice-saved':'hbee-saved',[])

  useEffect(()=>{
    function navigate(){
      go(location.hash.slice(1))
      setMenu(false)
      search('')

      window.scrollTo(0,0)
    }
    window.addEventListener('hashchange',navigate)
    return ()=>window.removeEventListener('hashchange',navigate)
  },[])
  const items = products.filter(p=>eligible(p) && cart[p.id]>0).map(p=>({id:p.id,qty:cart[p.id],price:p.price}))
  const subtotal=items.reduce((sum,i)=>sum+Math.round(i.price*100)*i.qty,0)/100
  const stale=Object.keys(cart).some(key=>{
    if(!cart[key])return false
    const piece=findProduct(key)
    return !piece || !eligible(piece) || cart[key]>Math.min(99,piece.stock)
  })
  const count = items.reduce((n,item)=>n+item.qty,0)
  function change(key,qty){
    sessionStorage.removeItem('attempt')
    setCart({...cart,[key]:qty})
  }
  const [preview,setPreview]=useState(()=>{
    try{return JSON.parse(sessionStorage.getItem('hbee-preview-receipt'))}catch{return null}
  })
  function finishOrder(receipt){
    if(receipt.preview){
      const summary={link:receipt.link,saved:receipt.saved,reference:receipt.reference,subtotal:receipt.subtotal,discount:receipt.discount,
        lines:items.map(i=>({...i,name:findProduct(i.id).name}))}
      setPreview(summary)
      try{sessionStorage.setItem('hbee-preview-receipt',JSON.stringify(summary))}catch{/* In-memory receipt still works. */}
      setCart({})
      sessionStorage.removeItem('attempt')
      location.replace('#receipt/'+receipt.reference)
      return
    }
    setCart({})
    sessionStorage.removeItem('attempt')
    location.replace('#track/'+receipt.link)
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
      <small>{priceLabel(p)}</small>
      {enquire&&<p>{p.reason||p.description}</p>}</a>{favourite(p)}
      {enquire&&<button onClick={()=>enquire(p)}>Ask about this piece</button>}
    </article>)}</div>
  }
  if(page==='track')return <><header style={{justifyContent:'center'}}><Brand/><ThemeSwitch/></header>
    <Tracking key={route} token={route.slice(6)}/></>
  if(page==='admin')return <><header style={{justifyContent:'center'}}><Brand/><ThemeSwitch/></header><ProductAdmin route={route}/></>
  function content(){
    if(page==='info')return <StorePage key={id} slug={id} state={info}/>
    if(page==='receipt'&&preview&&preview.reference===id)return <section className="wrap narrow">
      <h2>{preview.saved?'Order received':'Checkout preview complete'}</h2>
      <p className="checkoutNotice">{preview.saved?'Thank you. '+name+' has received your order. Save your reference below. No payment was taken, no stock was reserved and nothing will be shipped.':'No payment was taken. This summary is only in this tab. Nothing was sent to '+name+'.'}</p>
      <p>Reference · <strong>{preview.reference}</strong></p>
      {preview.lines.map(line=><p className="row" key={line.id}>{line.name} × {line.qty}<strong>{money(line.price*line.qty)}</strong></p>)}
      {preview.discount&&<p className="row">Discount · {preview.discount.code} <strong>−{money(preview.discount.amount)}</strong></p>}
      <p className="row">Subtotal <strong>{money(preview.subtotal)}</strong></p>
      {preview.saved&&/^[a-f0-9]{64}$/.test(preview.link)&&<>
        <a className="button" href={'#track/'+preview.link}>Track my order</a>
        <p>Keep your tracking link private. It expires after 90 days.</p>
      </>}
      <a className="button secondary" href="#shop">Continue shopping</a>
    </section>
    if(loading)return <p className="wrap" role="status">Loading the collection…</p>
    if(catalogueError)return <p className="wrap" role="alert">We couldn’t load the collection. Please try again.</p>
    if(!page) return <>
      {categories.length>0 && <section className="wrap">
        <div className="row"><h2>Shop by category</h2><a className="inline" href="#shop">Shop all <ArrowRight size={18}/></a></div>
        <div className="grid">{categories.map(c=><a key={c} className="category" href={shopLink(c)}>
          <Photo product={products.find(p=>p.category===c)}/><span>{c} <ArrowRight size={20}/></span>
        </a>)}</div>
      </section>}
    </>
    if(page==='saved') return <section className="wrap"><h2>Saved pieces</h2>
      {saved.some(findProduct)?cards(products.filter(p=>saved.includes(p.id))):<><p>Tap a heart in the shop to save a piece here.</p><a className="button" href="#shop">Explore the shop</a></>}</section>
    if(page==='shop'||page==='search'){
      const {group,category,matches}=section(page==='search'?'search':route)
      if(practising&&!products.length)return <section className="wrap">
        <h2>Practice piece unavailable</h2>
        <p>Exit practice, open Test necklace in Products, then restock and publish it to try another checkout.</p>
        <button className="button" onClick={()=>switchPractice(false)}>Return to Products</button>
      </section>
      if(!products.length && page!=='search')return <section className="wrap">
        <h2>{category||group?.title||'Our collections'}</h2>
        <CollectionGuide group={group} category={category}/>
        {(category||group)&&<a className="back" href="#shop">All collections</a>}
      </section>
      const list=products.filter(p=>matches(p) &&
        [p.name,p.category,p.description,groupFor(p.collection)?.title].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
      return <section className="wrap shopBrowse">
        {group && category && <small>{group.title}</small>}<h2>{category||group?.title||(page==='search'?'Search the collection':'Shop all')}</h2>
        <PhotoSearch pieces={list} cards={cards} query={query} search={search} focus={route==='search'}>
          <div className="filters">{['',...(group?.categories||categories)].map(c=><a className={(category||'')===c?'selected':''} aria-current={(category||'')===c?'page':undefined} key={c} href={c?shopLink(c,group):group?'#shop/'+group.id:'#shop'}>{c||'All'}</a>)}</div>
        </PhotoSearch>
      </section>
    }
    const p = findProduct(id)
    if(page==='product' && !p)return <p className="wrap">Piece unavailable. <a href="#shop">Back to shop →</a></p>
    if(page==='product' && p) return <section className="wrap detail">
      <a className="inline" href="#shop"><ArrowLeft size={18}/> Back to shop</a>
      <div className="split"><ProductPhotos key={p.id} piece={p}/><div>
        {p.weight_g&&<small>{p.weight_g} g {p.weight_basis==='pair'?'per pair':p.weight_basis==='each'?'per earring':''}</small>}
        {p.length_value&&p.length_unit&&<small>Length · {p.length_value} {p.length_unit}</small>}
        <small>{p.collection && groupFor(p.collection)?.title+' · '}{p.category}</small><h2>{p.name}</h2>
        {p.purity&&<p>Gold purity · {p.purity}</p>}{p.description&&<p>{p.description}</p>}<p className="piecePrice">{priceLabel(p)}</p>
        <div className="productGuides">{['size','care'].map(key=>info.pages[key]&&<a key={key} href={'#info/'+key}>{info.pages[key].title}</a>)}</div>
        <div className="actions">{eligible(p)?<button className="button" disabled={cart[id]>=Math.min(99,p.stock)} onClick={()=>{change(id,(cart[id]||0)+1);location.hash='bag'}}>
        {cart[id]>=Math.min(99,p.stock)?'Stock limit reached':'Add to bag'} <ShoppingBag size={19}/></button>:<a className="button" href={whatsapp?whatsapp+'?text='+encodeURIComponent('Hi '+name+'! Could you tell me more about '+p.name+'?'):instagram} target="_blank" rel="noreferrer">Ask about this piece</a>}{favourite(p)}</div>
      </div></div></section>
    if(page!=='checkout'&&page!=='bag')return <section className="wrap"><a href="#shop">Back to shop →</a></section>
    const checkout = page==='checkout' && count>0 && !stale
    return <section className="wrap narrow"><h2>{checkout?'Checkout':'Your bag'}</h2>
      {checkout&&<p className="checkoutNotice">Preview only. No payment will be taken.</p>}
      {stale&&<p role="alert">Some items are no longer available in the quantities selected.  <button className="remove" onClick={()=>{
        sessionStorage.removeItem('attempt')
        setCart(Object.fromEntries(items.map(i=>[i.id,Math.min(99,i.qty,findProduct(i.id).stock)])))
      }}>Update bag</button></p>}
      {!count?<p>Your bag is empty.</p>:<>
      {items.map(({id,qty})=><div className="item" key={id}><Photo product={findProduct(id)}/>
        <div><a href={'#product/'+id}>{findProduct(id).name}</a><small className="linePrice">{money(findProduct(id).price)} each</small>
        {checkout?<p>Quantity · {qty}</p>:<div className="step">
          <button disabled={qty===1} aria-label="Decrease quantity" onClick={()=>change(id,qty-1)}><Minus size={16}/></button>{qty}
          <button disabled={qty>=Math.min(99,findProduct(id).stock)} aria-label="Increase quantity" onClick={()=>change(id,qty+1)}><Plus size={16}/></button>
          <button className="remove" onClick={()=>change(id,0)}>Remove</button></div>}</div></div>)}
      {checkout?<Checkout items={items} subtotal={subtotal} finish={finishOrder}/>:<>
        <p className="row">Subtotal · {count} {count===1?'piece':'pieces'} <strong>{money(subtotal)}</strong></p>
        <button className="button" disabled={stale} onClick={()=>location.hash='checkout'}>Checkout <ArrowRight size={18}/></button>
      </>}
      </>}
      <a className="back" href={checkout&&count?'#bag':'#shop'}>{checkout&&count?'Edit bag':'Continue shopping'}</a>
    </section>
  }
  return <>
    {practising&&<div className="practiceSwitch">Practice catalogue · Fictional data <button onClick={()=>switchPractice(false)}>Exit practice</button></div>}
    <header className="bagHeader">
      <div className="mobile">
        <button className="icon" aria-label="Menu" aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button>
        <a className="icon" href="#search" aria-label="Search" onClick={()=>setMenu(false)}><Search/></a>
      </div>
      <Brand/>
      <ShopMenu open={menu} close={()=>setMenu(false)}/>
      <div className="tools" onClick={()=>setMenu(false)}>
        <a className="icon desktopSearch" href="#search" aria-label="Search"><Search/></a>
        <a className="icon" href="#saved" aria-label="Saved pieces"><Heart/></a>
        <a className="icon" aria-label="Shopping bag" href="#bag"><ShoppingBag/>{count>0&&<b>{count}</b>}</a>
        <ThemeSwitch/>
      </div>
    </header>
    {page!=='checkout'&&<Finder products={products} route={route} product={page==='product'?findProduct(id):null} cards={cards}/>}
    <main className={!page?"home":undefined}>
      {!page&&<HomeDisplay cards={cards} products={products}>
        <Hero hasProducts={products.length>0}/>
        {products.length>0&&<div className="discoveryLinks">
          <a href="#search/photo"><Camera/>Search by photo</a>
          {info.pages.size&&<a href="#info/size"><Ruler/>{info.pages.size.title}</a>}
          {info.pages.contact&&<a href="#info/contact"><MessageCircle/>{info.pages.contact.title}</a>}
        </div>}
      </HomeDisplay>}
      {content()}
    </main>
    <footer>
      <Brand/>
      <div className="businessInfo">
        <strong>{name}</strong>
        {description&&<p>{description}</p>}
        {locationText&&<p>{locationText}</p>}
        {hours&&<p>{hours}</p>}
      </div>
      <div className="support">
        {email&&<a href={'mailto:'+email}>{email}</a>}
        {handle&&<a href={instagram} target="_blank" rel="noreferrer">@{handle} ↗</a>}
        {whatsapp&&<a href={whatsapp} target="_blank" rel="noreferrer">WhatsApp ↗</a>}
        {phone&&<a href={call}>Call {phone}</a>}
      </div>
      <PageLinks pages={info.pages}/>
    </footer>
  </>
}
const invitation=consumeInvite()
createRoot(document.getElementById('root')).render(invitation!==undefined?<AcceptInvite tokens={invitation}/>:<BusinessProvider><App/></BusinessProvider>)
