import './bulk.css'
import Measurements from './Measurements'
import {measurementIssue,measurements} from './bulk'
import {isPlaceholder} from './storefront'
import {canPractise,practising,switchPractice} from './practice'
import {tagGroups,purities} from './attributes'
import AdminWelcome from './AdminWelcome'
import Orders,{orderAdmin} from './Orders'
import BusinessSettings from './BusinessSettings'
import SlideshowAdmin from './SlideshowAdmin'
import {collections,groupFor,unassigned} from './collections'
import React,{useEffect,useState} from 'react'
import {Camera,ChevronRight,Plus,ArrowLeft} from 'lucide-react'
import {client,checked,catalogueRows,deleteArchived,saveProduct,preparePhoto,usePhoto} from './productStore'
import {currency} from './shopSettings'
import './admin.css'

const BulkAdd=React.lazy(()=>import('./BulkAdd'))

function Thumbnail({path}){
  const photo=usePhoto(path)
  if(!photo?.src) return <span className="placeholder">{photo?.error?'Retry photo':<Camera/>}</span>
  return <img src={photo.src} alt="Product"/>
}

function Editor({item,finish,attributes}){
  const [size,setSize]=useState(item)
  const [file,setFile]=useState(null)
  const [preview,setPreview]=useState(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [group,setGroup]=useState(item.collection || '')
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
    const action=event.nativeEvent.submitter?.value
    const published=action==='publish'
    const archived=action==='archive'
    const form=new FormData(event.currentTarget)
    const name=form.get('name').trim()
    if(/^demo(?:\s|$)/i.test(name))return setError('Please enter a product name without the reserved prefix Demo.')
    if(!name)return setError('Add a product name.')
    if(published && (name===item.product_code||isPlaceholder(name)))return setError('Enter a real product name.')
    if(published && measurementIssue(size))return setError(measurementIssue(size))
    if(published && (!Number(stock)||(!file&&!item.photo_path)))
      return setError('Add a photo and at least one item in stock before publishing.')
    setBusy(true);setError('')
    try{
      await saveProduct(item,{...measurements(size),name,stock:Number(stock),published,archived,
        ...(form.has('attributes')?{finder_tags:form.getAll('tag'),purity:form.get('purity')||''}:{}),
        description:form.get('description').trim(),category:form.get('category'),collection:group,
        price:currency?(form.get('price')?Number(form.get('price')):null):item.price??null
      },file)
      if(archived)finish('Archived. Hidden from the shop.')
      else if(published)finish('Published to the shop.')
      else if(!Number(stock) && (item.published || item.sold_out))finish('Sold out. Hidden from the shop.')
      else finish('Draft saved. Hidden from the shop.')
    }catch(error){setError(error.code==='PGRST116'?'This product changed while you were editing. Nothing was saved. Return to Products and reopen it to check the latest stock.':'Save failed. Check your access and connection, then try again.')}
    finally{setBusy(false)}
  }
  async function manageArchive(remove){
    if(remove && !window.confirm('Permanently delete “'+item.name+'” and its photo? This cannot be undone.'))return
    setBusy(true)
    setError('')
    try{
      if(remove){
        const cleaned=await deleteArchived(item)
        finish(cleaned?'Product deleted.':'Product deleted. Its photo may still need removal from storage.')
      }else{
        checked(await client.from('products').update({archived:false,published:false})
          .eq('id',item.id).eq('archived',true).select('id').single())
        finish('Restored to drafts. Review stock before publishing.')
      }
    }catch(error){
      setError(['23001','23503'].includes(error.code)?'This piece has order history. Keep it archived.':'Could not change this item. Refresh and check your access.')
    }finally{setBusy(false)}
  }
  if(item.archived)return <section>
    <button className="inline" onClick={()=>finish('')}><ArrowLeft size={18}/> Products</button>
    <h2>{item.name}</h2>
    <p>Archived · Hidden from the shop</p>
    <Thumbnail path={item.photo_path}/>
    <p>{item.category} · {item.stock} in stock</p>
    <button disabled={busy} className="button" onClick={()=>manageArchive(false)}>Restore as draft</button>
    <button disabled={busy} className="danger" onClick={()=>manageArchive(true)}>Delete permanently</button>
    {error&&<p role="alert">{error}</p>}
  </section>
  return <form onSubmit={save}>
    <fieldset disabled={busy}>
      <button className="inline" type="button" onClick={()=>finish('')}><ArrowLeft size={18}/> Products</button>
      <h2>{item.id?'Edit product':'New product'}</h2>
      <label className="upload">{preview?<img src={preview} alt="New photo"/>:<Thumbnail path={item.photo_path}/>}
        <span>{file||item.photo_path?'Replace photo':'Add photo'}<small>JPEG, PNG or WebP · 20 MB max</small></span>
        <input type="file" aria-label="Product photo" accept="image/jpeg,image/png,image/webp" onChange={choose}/>
      </label>
      {item.product_code&&<small>{item.product_code}</small>}
      <div className="angleList">{item.angle_paths?.map(path=><Thumbnail key={path} path={path}/>)}</div>
      <label>Product name<input name="name" required maxLength={100} defaultValue={item.name}/></label>
      <label>Collection<select value={group} onChange={e=>{setGroup(e.target.value);setSize({...size,category:''})}}>
        <option value="">Unconfirmed · Shop All only</option>
        {collections.map(g=><option key={g.id} value={g.id}>{g.title}</option>)}
      </select></label>
      <label>Category<select key={group} required name="category" value={size.category==='Uncategorised'?'':size.category||''} onChange={e=>setSize({category:e.target.value})}>
        <option value="" disabled>Choose a category</option>
        {(groupFor(group)?.categories || unassigned).map(c=><option key={c}>{c}</option>)}
      </select></label>
      <Measurements value={size} change={patch=>setSize({...size,...patch})}/>
      {attributes&&<details className="pieceTags">
        <summary>Finder preferences &amp; purity</summary>
        <input type="hidden" name="attributes" value="yes"/>
        <small>Optional. Select only confirmed details. Leave blank when unsure.</small>
        {tagGroups.map(([label,choices])=><div key={label}><strong>{label}</strong>
          {choices.map(tag=><label key={tag}><input name="tag" type="checkbox" value={tag}
            defaultChecked={item.finder_tags?.includes(tag)}/>{tag==='gift'?'Suitable as a gift':tag==='occasion'?'Special occasions':tag}</label>)}
        </div>)}
        {group!=='silver'&&<label>Confirmed gold purity<select name="purity" key={group} defaultValue={item.collection===group?item.purity:''}>
          <option value="">Unconfirmed</option>
          {purities[group]?.map(k=><option key={k}>{k}</option>)}
        </select></label>}
        {!group&&<small>Choose a collection to specify purity.</small>}
      </details>}
      <label>Description<textarea rows="3" name="description" maxLength={1500} defaultValue={item.description}/></label>
      <div className="pair">
        <label>Price {currency}<input name="price" type="number" inputMode="decimal" min=".01" max="9999999999.99" step=".01" disabled={!currency} placeholder="On request" defaultValue={item.price??''}/></label>
        <label>Stock<input type="number" inputMode="numeric" required min="0" max="2147483647" value={stock} onChange={e=>setStock(e.target.value)}/></label>
      </div>
      <small>{currency?'Leave the price blank to show “Price on request”.':'Check the store currency setting.'}</small>
      <p>{Number(stock)===0?'Saving at zero stock hides this piece. Restock and publish to show it again.':'Save as draft to hide this piece. Publishing requires a photo.'}</p>
      {error&&<p role="alert">{error}</p>}
      <div className="pair">
        <button className="button secondary" value="draft">{Number(stock)===0 && item.published?"Save & hide":"Save draft"}</button>
        <button className="button" value="publish" disabled={!Number(stock)}>{busy?'Working…':item.published?'Update live':'Publish'}</button>
      </div>
      {item.id && item.archived!==undefined && <button className="archiveAction" value="archive">Save and archive</button>}
    </fieldset>
  </form>
}

function Inventory(){
  const [bulk,openBulk]=useState(false)
  const [filter,setFilter]=useState('All')
  const [rows,setRows]=useState(null)
  const [attributes,enable]=useState(false)
  useEffect(()=>{client.from('products').select('finder_tags,purity').limit(1).then(({error})=>enable(!error))},[])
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
    openBulk(false)
    if(text)setFilter(text.startsWith('Archived')?'Archived':'All')
    edit(null);setMessage(text)
    setRows(null);reload(n=>n+1)
    window.scrollTo(0,0)
  }
  const status=p=>p.archived?'Archived':p.published?'Published':p.sold_out?'Sold out':'Draft'
  const matches=(p,f)=>f==='All'?!p.archived:status(p)===f
  const visible=rows?.filter(p=>matches(p,filter))
  if(bulk)return <React.Suspense fallback={<p role="status">Opening photo review…</p>}><BulkAdd finish={finish}/></React.Suspense>
  if(item)return <Editor attributes={attributes||!!item.finder_tags} item={item} finish={finish}/>
  return <>
    <div className="row"><h2>Products</h2><button className="button" onClick={()=>edit({})}><Plus size={17}/>Add product</button></div>
    <button className="galleryLink" onClick={()=>{openBulk(true);window.scrollTo(0,0)}}><Camera size={19}/>Bulk Add from Photos <ChevronRight size={18}/></button>
    {rows&&<div className="stockFilters" role="group" aria-label="Filter inventory">
      {['All','Published','Draft','Sold out','Archived'].map(f=>
        <button key={f} aria-pressed={filter===f} onClick={()=>{setFilter(f);setMessage('')}}>
          {f} <span>{rows.filter(p=>matches(p,f)).length}</span>
        </button>)}
    </div>}
    <p role="status">{message||(!rows?'Loading…':!rows.length?'Add your first product.':'')}</p>
    {message.startsWith('Published')&&<a className="inline" href="#shop">View shop →</a>}
    {visible?.length===0&&rows.length>0&&<p>No products in this view.</p>}
    {visible?.map(p=><button key={p.id} className="productRow" onClick={()=>{edit(p);window.scrollTo(0,0)}}>
      <Thumbnail path={p.photo_path}/><span>{p.name}<small>{p.product_code&&p.product_code+" · "}{status(p)} · {p.stock} in stock</small></span><ChevronRight/>
    </button>)}
  </>
}

export default function ProductAdmin({route}){
  const orders=orderAdmin && (route==='admin/orders' || route.startsWith('admin/orders/'))
  const reference=route==='admin/orders'?'':route.slice('admin/orders/'.length)
  const [gallery,setGallery]=useState(false)
  const [user,setUser]=useState(null)
  const [status,setStatus]=useState('checking')
  const [error,setError]=useState('')
  useEffect(()=>{
    if(!client)return
    let version=0
    const {data}=client.auth.onAuthStateChange((event,session)=>{
      const current=++version
      if(!session){setUser(null);setGallery(false);setStatus('login');return}
      // Query after the auth callback releases its session lock.
      setTimeout(async()=>{
        try{
          const allowed=checked(await client.from('product_admins').select('user_id').eq('user_id',session.user.id))
          if(current===version){
            const approved=allowed.some(row=>row.user_id===session.user.id)
            setUser(approved?session.user:null)
            setStatus(approved?'approved':'denied')
          }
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
    <div className="row"><a href="#shop">← Shop</a>
      {['approved','denied'].includes(status)&&<button onClick={logout}>Sign out</button>}</div>
    {!client?<p>Admin sign-in is unavailable. Check your store settings.</p>:
      status==='checking'?<p>Checking access…</p>:
      status==='denied'?<p>Admin approval required. Check your account or database setup.</p>:
      status==='approved'?<>
        {route==='admin/settings'?<BusinessSettings/>:orders?<Orders reference={reference} back={()=>{location.hash="admin"}}/>:gallery?<SlideshowAdmin back={()=>setGallery(false)}/>:<>
          <AdminWelcome key={user.id} user={user}/>
          {orderAdmin&&<button className="galleryLink" onClick={()=>{location.hash="admin/orders"}}>Orders & delivery <ChevronRight size={18}/></button>}
          <button className="galleryLink" onClick={()=>{location.hash='admin/settings'}}>Business settings <ChevronRight size={18}/></button>
          <button className="galleryLink" onClick={()=>setGallery(true)}>Homepage slideshow <ChevronRight size={18}/></button>
          {canPractise&&<button className="galleryLink" onClick={()=>switchPractice(!practising)}>
            {practising?'Exit practice catalogue':'Open practice catalogue'} <ChevronRight size={18}/>
          </button>}
          <Inventory/>
        </>}
      </>:
      <form onSubmit={login}>
        <h2>Owner sign in</h2>
        <label>Email<input name="email" autoComplete="username" type="email" required/></label>
        <label>Password<input name="password" autoComplete="current-password" type="password" required/></label>
        <button className="button">Sign in</button>
      </form>}
    {error&&<p role="alert">{error}</p>}
  </main>
}
