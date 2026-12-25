import AccountSecurity,{Challenge,PasswordField} from './AccountSecurity'
import {staffStatus,adminAccess} from './staffEnvironment'
import Staff,{Maintenance} from './Staff'
import './bulk.css'
import {maxPhotos,productPaths} from './gallery'
import Measurements from './Measurements'
import {measurementIssue,measurements} from './bulk'
import {isPlaceholder} from './storefront'
import {canPractise,practising,switchPractice} from './practice'
import {tagGroups,purities} from './attributes'
import AdminWelcome from './AdminWelcome'
import Orders,{orderAdmin} from './Orders'
import {DisplayEditor} from './HomeDisplay'
import Discounts from './Discounts'
import BusinessSettings from './BusinessSettings'
import ContentManager from './ContentManager'
import SlideshowAdmin from './SlideshowAdmin'
import {collections,groupFor,unassigned} from './collections'
import React,{useEffect,useState} from 'react'
import {Camera,ChevronRight,Plus,ArrowLeft} from 'lucide-react'
import {client,checked,catalogueRows,changeTrash,saveProduct,preparePhoto,usePhoto} from './productStore'
import {currency} from './shopSettings'
import './admin.css'

const BulkAdd=React.lazy(()=>import('./BulkAdd'))

function Thumbnail({path}){
  const photo=usePhoto(path)
  if(!photo?.src) return <span className="placeholder">{photo?.error?'Retry photo':<Camera/>}</span>
  return <img src={photo.src} alt="Product"/>
}

function NewPhoto({blob}){
  const [url,setUrl]=useState(null)
  useEffect(()=>{
    const src=URL.createObjectURL(blob)
    setUrl(src)
    return ()=>URL.revokeObjectURL(src)
  },[blob])
  return url?<img src={url} alt="New product photo"/>:null
}

function Editor({item,finish,attributes}){
  const [size,setSize]=useState(item)
  const [gallery,setGallery]=useState(()=>productPaths(item).map(path=>({path})))
  const [photoMessage,report]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [group,setGroup]=useState(item.collection || '')
  const [stock,setStock]=useState(String(item.stock??0))
  async function choose(event){
    const files=Array.from(event.target.files)
    event.target.value=''
    if(!files.length)return
    if(files.length+gallery.length>maxPhotos)return report('Choose up to '+(maxPhotos-gallery.length)+' more photos.')
    setBusy(true)
    setError('')
    const additions=[],failed=[]
    try{
      for(const file of files){
        report('Preparing '+(additions.length+failed.length+1)+' of '+files.length+'…')
        try{additions.push({id:crypto.randomUUID(),blob:await preparePhoto(file)})}
        catch{failed.push(file.name)}
      }
      setGallery([...gallery,...additions])
      report(failed.length?'Could not read '+failed.join(', ')+'. Try JPEG, PNG or WebP up to 20 MB each.':'')
    }finally{setBusy(false)}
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
    if(published && (!Number(stock)||!gallery.length))
      return setError('Add a photo and at least one item in stock before publishing.')
    setBusy(true);setError('')
    try{
      const cleaned=await saveProduct(item,{...measurements(size),name,stock:Number(stock),published,archived,
        ...(form.has('attributes')?{finder_tags:form.getAll('tag'),purity:form.get('purity')||''}:{}),
        description:form.get('description').trim(),category:form.get('category'),collection:group,
        price:currency?(form.get('price')?Number(form.get('price')):null):item.price??null
      },gallery)
      if(!cleaned)finish('Product saved. Some unused photos may still need removal from storage.')
      else if(archived)finish('Archived. Hidden from the shop.')
      else if(published)finish('Published to the shop.')
      else if(!Number(stock) && (item.published || item.sold_out))finish('Sold out. Hidden from the shop.')
      else finish('Draft saved. Hidden from the shop.')
    }catch(error){setError(error.code==='PGRST116'?'This product changed while you were editing. Nothing was saved. Return to Products and reopen it to check the latest stock.':'Save failed. Check your access and connection, then try again.')}
    finally{setBusy(false)}
  }
  async function manageArchive(remove){
    if(remove && !confirmTrash(item))return
    setBusy(true)
    setError('')
    try{
      if(remove){
        await changeTrash(item)
        finish('Moved to Trash. Restore within 30 days.')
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
    <button disabled={busy} className="danger" onClick={()=>manageArchive(true)}>Move to Trash</button>
    {error&&<p role="alert">{error}</p>}
  </section>
  return <form onSubmit={save}>
    <fieldset disabled={busy}>
      <button className="inline" type="button" onClick={()=>finish('')}><ArrowLeft size={18}/> Products</button>
      <h2>{item.id?'Edit product':'New product'}</h2>
      {item.product_code&&<small>{item.product_code}</small>}
      <h3>Product photos · {gallery.length}/{maxPhotos}</h3>
      <div className="productGallery">{gallery.map((photo,i)=><div key={photo.path||photo.id}>
        {photo.path?<Thumbnail path={photo.path}/>:<NewPhoto blob={photo.blob}/>}
        {i===0?<strong>Cover photo</strong>:<button type="button" onClick={()=>setGallery([photo,...gallery.filter(p=>p!==photo)])}>Make cover</button>}
        <button type="button" className="danger" aria-label={'Remove photo '+(i+1)} onClick={()=>{setGallery(gallery.filter(p=>p!==photo));report('')}}>Remove</button>
      </div>)}</div>
      {gallery.length<maxPhotos&&<label className="upload"><Camera/>
        <span>{gallery.length?'Add more photos':'Add photos'}<small>Select multiple · JPEG, PNG or WebP · 20 MB each</small></span>
        <input type="file" multiple aria-label="Product photos" accept="image/jpeg,image/png,image/webp" onChange={choose}/>
      </label>}
      <small>Save the product to apply photo changes. The cover appears in the shop.</small>
      {photoMessage&&<p role="status">{photoMessage}</p>}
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

function TrashRow({piece,busy,restore}){
  const expiry=new Date(Date.parse(piece.trashed_at)+30*86400000)
  const expired=expiry<=new Date()
  return <div className="inventoryItem">
    <div className="productRow">
      <Thumbnail path={piece.photo_path}/>
      <span>{piece.name}<small>{piece.product_code}</small>
        <small>{expired?'Awaiting permanent deletion':'Restore before '+expiry.toLocaleString('en-GB',{timeZone:'Africa/Lagos',dateStyle:'medium',timeStyle:'short'})}</small>
      </span>
    </div>
    {!expired&&<button className="inline" disabled={busy} onClick={restore}>Restore</button>}
  </div>
}

function confirmTrash(p){
  return window.confirm('Move “'+p.name+'”'+(p.product_code?' ('+p.product_code+')':'')+' to Trash? You can restore it for 30 days before permanent deletion.')
}

function Inventory(){
  const [deleting,setDeleting]=useState(false)
  async function remove(p){
    if(!p.trashed_at&&!confirmTrash(p))return
    setDeleting(true)
    try{
      await changeTrash(p,Boolean(p.trashed_at))
      finish(p.trashed_at?'Restored to drafts. Review before publishing.':'Moved to Trash. Restore within 30 days.')
    }catch(error){
      if(['23001','23503'].includes(error.code)){
        finish(p.archived?'This piece has order history. Keep it archived.':'This piece has order history. Open it and choose Save and archive to hide it.')
      }else if(error.code==='P0002')finish('The product changed or the recovery period ended. Check the updated list.')
      else finish('Could not update Trash. Check your connection and refresh.')
    }finally{setDeleting(false)}
  }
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
  const status=p=>p.trashed_at?'Trash':p.archived?'Archived':p.published?'Published':p.sold_out?'Sold out':'Draft'
  const matches=(p,f)=>f==='All'?!p.archived:status(p)===f
  const visible=rows?.filter(p=>matches(p,filter))
  if(bulk)return <React.Suspense fallback={<p role="status">Opening photo review…</p>}><BulkAdd finish={finish}/></React.Suspense>
  if(item)return <Editor attributes={attributes||!!item.finder_tags} item={item} finish={finish}/>
  return <>
    <div className="row"><h2>Products</h2><button className="button" onClick={()=>edit({})}><Plus size={17}/>Add product</button></div>
    <button className="galleryLink" onClick={()=>{openBulk(true);window.scrollTo(0,0)}}><Camera size={19}/>Bulk Add from Photos <ChevronRight size={18}/></button>
    {rows&&<div className="stockFilters" role="group" aria-label="Filter inventory">
      {['All','Published','Draft','Sold out','Archived','Trash'].map(f=>
        <button key={f} aria-pressed={filter===f} onClick={()=>{setFilter(f);setMessage('')}}>
          {f} <span>{rows.filter(p=>matches(p,f)).length}</span>
        </button>)}
    </div>}
    <p role="status">{message||(!rows?'Loading…':!rows.length?'Add your first product.':'')}</p>
    {message.startsWith('Published')&&<a className="inline" href="#shop">View shop →</a>}
    {visible?.length===0&&rows.length>0&&<p>No products in this view.</p>}
    {filter==='Trash'&&<p>Products and photos are kept for 30 days. Restored pieces return to drafts. Dates are shown in Nigeria time.</p>}
    {visible?.map(p=>p.trashed_at?<TrashRow key={p.id} piece={p} busy={deleting} restore={()=>remove(p)}/>:<div key={p.id} className="inventoryItem"><button disabled={deleting} className="productRow" onClick={()=>{edit(p);window.scrollTo(0,0)}}>
      <Thumbnail path={p.photo_path}/><span>{p.name}<small>{p.product_code&&p.product_code+" · "}{status(p)} · {p.stock} in stock</small></span><ChevronRight/>
    </button>
      <button className="danger" aria-label={'Move '+p.name+' to Trash'} disabled={deleting} onClick={()=>remove(p)}>Trash</button>
    </div>)}
  </>
}

export default function ProductAdmin({route}){
  const orders=orderAdmin && (route==='admin/orders' || route.startsWith('admin/orders/'))
  const reference=route==='admin/orders'?'':route.slice('admin/orders/'.length)
  const [signingIn,setSigningIn]=useState(false)
  const [profile,setProfile]=useState(null)
  const role=profile?.role
  const permissions=profile?.permissions||[]
  const owner=role==='owner'
  const permitted=adminAccess(role,route,orderAdmin,permissions)
  const [gallery,setGallery]=useState(false)
  const [user,setUser]=useState(null)
  const [status,setStatus]=useState('checking')
  const [error,setError]=useState('')
  useEffect(()=>{
    if(!client)return
    let version=0
    const {data}=client.auth.onAuthStateChange((event,session)=>{
      const current=++version
      if(!session){setUser(null);setProfile(null);setGallery(false);setStatus('login');if(event==='SIGNED_OUT'&&route!=='admin')location.hash='admin';return}
      // Query after the auth callback releases its session lock.
      setTimeout(async()=>{
        try{
          const {data:account,error}=await client.rpc('my_staff_access')
          const allowed=account?.role
          if(current===version){
            const result=staffStatus(account,error)
            const approved=result==='approved'
            setProfile(account)
            if(allowed!=='owner')setGallery(false)
            setUser(approved?session.user:null)
            setStatus(result)
          }
        }catch{if(current===version)setStatus('unavailable')}
      },0)
    })
    const check=async()=>{
      const current=version
      const {data:session}=await client.auth.getSession()
      if(!session.session||current!==version)return
      const {data:account,error}=await client.rpc('my_staff_access')
      const next=account?.role
      if(current!==version)return
      const result=staffStatus(account,error)
      if(result!=='approved')setStatus(result)
      else {setUser(session.session.user);setStatus('approved');setProfile(account);if(next!=='owner')setGallery(false)}
    }
    window.addEventListener('focus',check)
    const timer=setInterval(check,60000)
    return ()=>{version++;clearInterval(timer);window.removeEventListener('focus',check);data.subscription.unsubscribe()}
  },[route])
  async function login(event){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    setError('')
    if(signingIn)return
    setSigningIn(true)
    const email=form.get('email').trim()
    try{checked(await client.auth.signInWithPassword({email,password:form.get('password')}))}
    catch(error){setError(error?.status===429?'Too many attempts. Wait before trying again.':'Sign-in failed. Check your account and try again.')}
    finally{setSigningIn(false)}
  }
  async function logout(){
    setStatus('checking')
    const {error}=await client.auth.signOut({scope:'local'})
    if(error){setStatus('denied');setError('Unable to sign out. Try again or close this tab.')}
    else setError('')
  }
  return <main className="admin wrap narrow">
    <div className="row"><a href="#shop">← Shop</a>
      {['approved','denied','missing','unavailable','challenge','expired'].includes(status)&&<button onClick={logout}>Sign out</button>}</div>
    {!client?<p>Admin sign-in is unavailable. Check your store settings.</p>:
      status==='checking'?<p>Checking access…</p>:
      status==='challenge'?<Challenge/>:
      status==='expired'?<p role="alert">Session ended. Sign out here and sign in again.</p>:
      status==='missing'?<p role="alert">Sign-in succeeded, but this database has no staff roles installed. The Owner must complete the staff migration first.</p>:
      status==='unavailable'?<p role="alert">Unable to check staff permissions. Check your connection and retry.</p>:
      status==='denied'?<p>Access denied. Your staff account may be pending or revoked. Contact the Owner.</p>:
      status==='approved'?<>
        {!permitted?<section><h2>Access denied</h2><p>Your role cannot open this section.</p><a href="#admin">Back to dashboard</a></section>:
        route==='admin/content'?<ContentManager key={user.id}/>:
        route==='admin/staff'?<Staff/>:route==='admin/discounts'?<Discounts/>:route==='admin/display'?<DisplayEditor/>:route==='admin/slideshow'?<SlideshowAdmin back={()=>{location.hash='admin/settings'}}/>:route==='admin/settings'?<BusinessSettings/>:orders?<Orders key={role} owner={owner} reference={reference} back={()=>{location.hash="admin"}}/>:owner&&gallery?<SlideshowAdmin back={()=>setGallery(false)}/>:<>
          <AdminWelcome key={user.id} user={user} profile={profile} onSave={setProfile}/>
          <AccountSecurity key={'security-'+user.id} user={user}/>
          {permissions.includes('diagnostics')&&<Maintenance/>}
          {orderAdmin&&permissions.includes('orders')&&<button className="galleryLink" onClick={()=>{location.hash="admin/orders"}}>Orders & delivery <ChevronRight size={18}/></button>}
          {owner&&<>
          <button className="galleryLink" onClick={()=>{location.hash='admin/staff'}}>Staff &amp; Permissions <ChevronRight size={18}/></button>
          <button className="galleryLink" onClick={()=>{location.hash='admin/settings'}}>Business settings <ChevronRight size={18}/></button>
          <button className="galleryLink" onClick={()=>{location.hash='admin/content'}}>Content Management <ChevronRight size={18}/></button>
          <button className="galleryLink" onClick={()=>{location.hash='admin/display'}}>Featured products, new arrivals &amp; banners <ChevronRight size={18}/></button>
          <button className="galleryLink" onClick={()=>setGallery(true)}>Homepage slideshow <ChevronRight size={18}/></button>
          {canPractise&&<button className="galleryLink" onClick={()=>switchPractice(!practising)}>
            {practising?'Exit practice catalogue':'Open practice catalogue'} <ChevronRight size={18}/>
          </button>}
          </>}
          {permissions.includes('discounts')&&<button className="galleryLink" onClick={()=>{location.hash='admin/discounts'}}>Discount codes <ChevronRight size={18}/></button>}
          {permissions.includes('products')&&<Inventory/>}
        </>}
      </>:
      <form onSubmit={login}>
        <h2>Staff sign in</h2>
        <label>Email<input name="email" autoComplete="username" type="email" required/></label>
        <PasswordField label="Password" current/>
        <button className="button" disabled={signingIn}>{signingIn?'Signing in…':'Sign in'}</button>
      </form>}
    {error&&<p role="alert">{error}</p>}
  </main>
}
