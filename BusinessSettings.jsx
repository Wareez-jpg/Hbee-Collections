import React,{createContext,useContext,useEffect,useState} from 'react'
import {client,checked} from './productStore'
const defaults={name:'Shop',caption:'',phone:'',chat:'',handle:'',threshold:2}
const storage=client?.storage.from('branding')
const slots={logo:'Header logo',icon:'Browser icon',share:'Home screen and sharing image',cover:'Slideshow cover',samples:'Starter slideshow grid (four photos in a square)'}
const extensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}
function imageUrl(path){
  if(typeof path!=="string"||!path)return ''
  if(/^\/[\w-]+\.(png|svg)$/.test(path))return path
  return /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(path)?storage.getPublicUrl(path).data.publicUrl:''
}

// Import existing selections once. SVG originals are rasterized locally so
// the public upload bucket only needs to accept ordinary photos.
async function originalFile(path){
  const url=imageUrl(path)
  if(!url)throw Error('Unknown artwork')
  if(url.endsWith('.png')){
    const response=await fetch(url)
    if(!response.ok)throw Error('Missing artwork')
    return response.blob()
  }
  const img=new Image()
  img.src=url
  await img.decode()
  const canvas=document.createElement('canvas')
  canvas.width=img.naturalWidth*2
  canvas.height=img.naturalHeight*2
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Artwork conversion failed')),'image/png'))
}

function Picture({label,path,file,change}){
  const [preview,setPreview]=useState('')
  useEffect(()=>{
    if(!file)return
    const url=URL.createObjectURL(file)
    setPreview(url)
    return ()=>URL.revokeObjectURL(url)
  },[file])
  const src=file?preview:file===null?'':imageUrl(path)
  return <div>
    <label>{label}
      {src&&<img style={{display:'block',width:120,height:84,objectFit:'contain',background:'#252220'}} src={src} alt={label}/>}
      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>{
        const input=event.target
        const selected=input.files[0]
        input.value=''
        if(selected)change(selected)
      }}/>
    </label>
    {src&&<button type="button" className="inline" onClick={()=>change(null)}>Remove {label.toLowerCase()}</button>}
    {file!==undefined&&<button type="button" className="galleryLink" onClick={()=>change(undefined)}>Undo change</button>}
  </div>
}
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
  const art=Object.fromEntries(Object.keys(slots).map(key=>[key,imageUrl(current.images?.[key])]))
  useEffect(()=>{
    document.title=[current.name,current.caption].filter(Boolean).join(' | ')
    const nodes=[]
    function add(tag,attrs){
      const node=document.createElement(tag)
      for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value)
      document.head.append(node)
      nodes.push(node)
    }
    add('meta',{property:'og:title',content:current.name})
    add('meta',{property:'og:description',content:current.description||current.caption})
    const icon=art.icon||art.logo
    const share=art.share||art.logo||icon
    if(icon)add('link',{rel:'icon',href:icon})
    if(share){
      add('link',{rel:'apple-touch-icon',href:share})
      add('meta',{property:'og:image',content:new URL(share,location.href).href})
      add('meta',{property:'og:image:alt',content:current.name})
    }
    return ()=>nodes.forEach(node=>node.remove())
  },[current])
  const value={...current,art,settings,setSettings,reload:()=>{setSettings(null);retry(n=>n+1)},
    locationText:current.location,
    instagram:current.handle&&'https://www.instagram.com/'+current.handle+'/',
    instagramChat:current.handle&&'https://ig.me/m/'+current.handle,
    call:current.phone&&'tel:'+current.phone.replaceAll(' ',''),
    whatsapp:current.chat&&'https://wa.me/'+current.chat.slice(1)}
  return <Business.Provider value={value}>{children}</Business.Provider>
}

function Editor({initial}){
  const {setSettings,reload}=useBusiness()
  const [files,setFiles]=useState({})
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
    data.stock_email=data.stock_email==='yes'
    const changes={...files}
    const unchanged=['logo','icon','share'].filter(key=>initial.images?.[key]&&changes[key]===undefined)
    if(data.name!==initial.name&&unchanged.length){
      if(window.confirm('Remove existing logo and icons with the old name? Choose Cancel to keep the artwork.')){
        for(const key of unchanged)changes[key]=null
      }
    }
    const uploaded=[]
    setBusy(true)
    show('')
    try{
      data.images={...initial.images}
      for(const key of Object.keys(slots)){
        let file=changes[key]
        const previous=data.images[key]
        if(file===undefined&&previous?.startsWith('/'))file=await originalFile(previous)
        if(file===undefined)continue
        if(!file){delete data.images[key];continue}
        const path=crypto.randomUUID()+'.'+extensions[file.type]
        const bitmap=await createImageBitmap(file)
        bitmap.close()
        checked(await storage.upload(path,file,{contentType:file.type,upsert:false}))
        uploaded.push(path)
        data.images[key]=path
      }
      const saved=checked(await client.from('business_settings').update({...data,revision:crypto.randomUUID()})
        .eq('id',1).eq('revision',initial.revision).select().single())
      setSettings(saved)
      setFiles({})
      const old=Object.values(initial.images||{}).filter(path=>!path.startsWith("/")&&!Object.values(saved.images).includes(path))
      if(old.length)storage.remove(old).catch(()=>{})
      fail(false)
      show('Settings saved. Your storefront has been updated.')
    }catch{
      // Storage policy also protects referenced files if the save response was lost.
      if(uploaded.length)storage.remove(uploaded).catch(()=>{})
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
      {field('headline','Homepage headline',{maxLength:70})}
      <h3>Brand images</h3>
      {Object.values(initial.images||{}).some(path=>path.startsWith('/'))&&<p>The first save copies the selected original artwork to the store. This may take a moment.</p>}
      <p>Choose a PNG, JPEG or WebP up to 5 MB. Changes appear after saving. Remove the logo to show the business name as text. When renaming the shop, replace any artwork that contains the old name.</p>
      {Object.entries(slots).map(([key,label])=><Picture key={key} label={label} path={initial.images?.[key]} file={files[key]}
        change={file=>{
          if(file&&(!extensions[file.type]||file.size>5000000))return show('Choose a PNG, JPEG or WebP up to 5 MB.')
          show('')
          setFiles(old=>({...old,[key]:file}))
        }}/>)}
      <p>Cover and grid only appear when selected in the homepage slideshow. Save settings before opening the <a href="#admin/slideshow">slideshow editor</a>.</p>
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
      <p>Highlight pieces with this many units or fewer in the dashboard.</p>
      <label>Low-stock email<select name="stock_email" defaultValue={initial.stock_email?'yes':'no'}>
        <option value="no">Off</option><option value="yes">Daily summary of new alerts</option>
      </select></label>
      <p>Goes to the private order inbox. A piece can trigger another alert after restocking above the warning level.</p>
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
