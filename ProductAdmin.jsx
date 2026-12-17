import React,{useEffect,useState} from 'react'
import {Camera,ChevronRight,Plus,ArrowLeft} from 'lucide-react'
import {client,checked,catalogueRows,saveProduct,preparePhoto,usePhoto} from './productStore'
import {currency} from './shopSettings'
import './admin.css'

function Thumbnail({path}){
  const photo=usePhoto(path)
  if(!photo?.src) return <span className="placeholder">{photo?.error?'Retry photo':<Camera/>}</span>
  return <img src={photo.src} alt="Product"/>
}

function Editor({item,finish}){
  const [file,setFile]=useState(null)
  const [preview,setPreview]=useState(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [stock,setStock]=useState(String(item.stock??0))
  useEffect(()=>{
    if(!file)return
    const src=URL.createObjectURL(file)
    setPreview(src)
    return ()=>URL.revokeObjectURL(src)
  },[file])
  async function choose(event){
    const selected=event.target.files[0]
    if(!selected)return
    setBusy(true);setError('')
    try{setFile(await preparePhoto(selected))}
    catch{setError('Choose a JPEG, PNG or WebP image up to 20 MB.')}
    finally{setBusy(false);event.target.value=''}
  }
  async function save(event){
    event.preventDefault()
    const published=event.nativeEvent.submitter?.value==='publish'
    const form=new FormData(event.currentTarget)
    const name=form.get('name').trim()
    if(!name)return setError('Add a product name.')
    if(published && (!Number(stock)||(!file&&!item.photo_path)))
      return setError('Add a photo and at least one item in stock before publishing.')
    setBusy(true);setError('')
    try{
      await saveProduct(item,{name,stock:Number(stock),published,
        description:form.get('description').trim(),category:form.get('category'),
        price:currency?(form.get('price')?Number(form.get('price')):null):item.price??null
      },file)
      finish(published?'Published to the shop.':'Draft saved. Hidden from the shop.')
    }catch{setError('Save failed. Check your access and connection, then try again.')}
    finally{setBusy(false)}
  }
  return <form onSubmit={save}>
    <fieldset disabled={busy}>
      <button className="inline" type="button" onClick={()=>finish('')}><ArrowLeft size={18}/> Products</button>
      <h2>{item.id?'Edit product':'New product'}</h2>
      <label className="upload">{preview?<img src={preview} alt="New photo"/>:<Thumbnail path={item.photo_path}/>}
        <span>{file||item.photo_path?'Replace photo':'Add photo'}<small>JPEG, PNG or WebP · 20 MB max</small></span>
        <input type="file" aria-label="Product photo" accept="image/jpeg,image/png,image/webp" onChange={choose}/>
      </label>
      <label>Product name<input name="name" required maxLength={100} defaultValue={item.name}/></label>
      <label>Category<select name="category" defaultValue={item.category}>
        {['Necklaces','Bracelets','Earrings','Rings'].map(c=><option key={c}>{c}</option>)}
      </select></label>
      <label>Description<textarea rows="3" name="description" maxLength={1500} defaultValue={item.description}/></label>
      <div className="pair">
        <label>Price {currency}<input name="price" type="number" inputMode="decimal" min=".01" max="9999999999.99" step=".01" disabled={!currency} placeholder="On request" defaultValue={item.price??''}/></label>
        <label>Stock<input type="number" inputMode="numeric" required min="0" max="2147483647" value={stock} onChange={e=>setStock(e.target.value)}/></label>
      </div>
      {!currency&&<small>Prices stay on request until a store currency is set.</small>}
      <p>Save as draft to hide this piece. Publishing requires a photo and stock above zero.</p>
      {error&&<p role="alert">{error}</p>}
      <div className="pair">
        <button className="button secondary" value="draft">Save draft</button>
        <button className="button" value="publish">{busy?'Working…':item.published?'Update live':'Publish'}</button>
      </div>
    </fieldset>
  </form>
}

function Inventory(){
  const [rows,setRows]=useState(null)
  const [item,edit]=useState(null)
  const [message,setMessage]=useState('')
  const [revision,reload]=useState(0)
  useEffect(()=>{
    let active=true
    catalogueRows(true).then(data=>{if(active)setRows(data)})
      .catch(()=>{if(active)setMessage('Unable to load products. Reload to try again.')})
    return ()=>{active=false}
  },[revision])
  function finish(text){
    edit(null);setMessage(text)
    if(text){setRows(null);reload(n=>n+1)}
    window.scrollTo(0,0)
  }
  if(item)return <Editor item={item} finish={finish}/>
  return <>
    <div className="row"><h2>Products</h2><button className="button" onClick={()=>edit({})}><Plus size={17}/>Add product</button></div>
    <p role="status">{message||(!rows?'Loading…':!rows.length?'Add your first demo product.':'')}</p>
    {message.startsWith('Published')&&<a className="inline" href="#shop">View shop →</a>}
    {rows?.map(p=><button key={p.id} className="productRow" onClick={()=>{edit(p);window.scrollTo(0,0)}}>
      <Thumbnail path={p.photo_path}/><span>{p.name}<small>{p.published?'Published':'Draft'} · {p.stock} in stock</small></span><ChevronRight/>
    </button>)}
  </>
}

export default function ProductAdmin(){
  const [status,setStatus]=useState('checking')
  const [error,setError]=useState('')
  useEffect(()=>{
    if(!client)return
    let version=0
    const {data}=client.auth.onAuthStateChange((event,session)=>{
      const current=++version
      if(!session)return setStatus('login')
      // Query after the auth callback releases its session lock.
      setTimeout(async()=>{
        try{
          const allowed=checked(await client.from('product_admins').select('user_id').eq('user_id',session.user.id))
          if(current===version)setStatus(allowed.length?'approved':'denied')
        }catch{if(current===version)setStatus('denied')}
      },0)
    })
    return ()=>{version++;data.subscription.unsubscribe()}
  },[])
  async function login(event){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    setError('')
    try{checked(await client.auth.signInWithPassword({email:form.get('email').trim(),password:form.get('password')}))}
    catch{setError('Sign-in failed. Check your account and try again.')}
  }
  async function logout(){
    setStatus('checking')
    const {error}=await client.auth.signOut({scope:'local'})
    if(error){setStatus('denied');setError('Unable to sign out. Try again or close this tab.')}
  }
  return <main className="admin wrap narrow">
    {import.meta.env.VITE_SUPABASE_URL?.startsWith("http://127.0.0.1:")&&<small>Local test only · Use dummy details</small>}
    <div className="row"><a href="#shop">← Shop</a>
      {['approved','denied'].includes(status)&&<button onClick={logout}>Sign out</button>}</div>
    {!client?<p>Connect the development project using .env.local to enable product admin.</p>:
      status==='checking'?<p>Checking access…</p>:
      status==='denied'?<p>Admin approval required. Check your account or database setup.</p>:
      status==='approved'?<Inventory/>:
      <form onSubmit={login}>
        <h2>Product admin</h2><p>Hbee Collections · Development</p>
        <label>Email<input name="email" autoComplete="username" type="email" required/></label>
        <label>Password<input name="password" autoComplete="current-password" type="password" required/></label>
        <button className="button">Sign in</button>
      </form>}
    {error&&<p role="alert">{error}</p>}
  </main>
}
