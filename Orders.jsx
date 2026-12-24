import {validDelivery,validPhone,validEmail} from './checkoutContact.js'
import {practising} from './practice'
import {PrintOrder} from './Reports.jsx'
import Customers from './Customers'
import {isPlaceholder,canAddToBag} from './storefront'
import BusinessOverview from './BusinessOverview'
import {deliveryChoices} from './storefront'
import {useBusiness} from './BusinessSettings'
import React,{useState,useEffect} from 'react'
import {ChevronRight,ArrowLeft} from 'lucide-react'
import {client,checked,catalogueRows,staffSandbox} from './productStore'
import {priceLabel} from './finder'
import './orders.css'

// Only the isolated test server supplies this boolean. Never point test sales at Supabase.
export const testOrders=import.meta.env.DEV && import.meta.env.VITE_ORDER_TEST===true &&
  ['http://127.0.0.1:5187','http://127.0.0.1:5196','http://127.0.0.1:5233'].includes(import.meta.env.VITE_SUPABASE_URL)
const hosted=import.meta.env.PROD && Boolean(client)
const mailEnabled=hosted&&!staffSandbox || testOrders && import.meta.env.VITE_OWNER_MAIL_ENABLED===true
// Optional owner-only view for a development database after its migration.
export const orderAdmin=hosted || staffSandbox || testOrders || (import.meta.env.DEV && import.meta.env.VITE_ORDER_ADMIN==='true')
export const money=value=>priceLabel({price:Number(value)},'NGN')
const date=value=>new Date(value).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})
const next={Received:'Processing',Processing:'Shipped',Shipped:'Delivered'}
const labels={Processing:'Start processing',Shipped:'Mark shipped',Delivered:'Mark delivered'}

export function Checkout(props){
  if(testOrders)return <PracticeCheckout {...props}/>
  return <GuestPreview {...props}/>
}

// Only Vercel has the server endpoint. Local catalogue previews stay browser-only.
function GuestPreview({items,subtotal,finish}){
  const [code,typeCode]=useState('')
  const [discount,apply]=useState(null)
  const [buyer,review]=useState(null)
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  const panel=React.useRef(null)
  useEffect(()=>{
    if(buyer)panel.current?.focus()
  },[buyer])
  async function checkDetails(event){
    event.preventDefault()
    const fields=Object.fromEntries(Array.from(new FormData(event.currentTarget),([key,value])=>[key,value.trim()]))
    if(!validDelivery(fields))return fail('Check your name and delivery address. Leave out website links.')
    if(!validPhone(fields.phone))return fail('Check your phone number.')
    if(!validEmail(fields.email))return fail('Check your email address.')
    fail('')
    const coupon=code.trim().toUpperCase()
    apply(null)
    if(coupon){
      wait(true)
      try{
        const amount=checked(await client.rpc('discount_quote',{coupon,amount:subtotal}))
        if(!(amount>0))return fail('Check the code, minimum spend and expiry date.')
        apply({code:coupon,amount:Number(amount)})
      }catch{return fail('Could not verify that discount. Try again.')}
      finally{wait(false)}
    }
    review(fields)
  }
  async function complete(){
    if(busy)return
    wait(true)
    fail('')
    try{
      if(hosted&&!staffSandbox){
        const attempt=sessionStorage.attempt||crypto.randomUUID()
        sessionStorage.attempt=attempt
        const response=await fetch('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({attempt,items,buyer,discount}),signal:AbortSignal.timeout(25000)})
        const result=await response.json()
        if(!response.ok)return fail(({details:'Check your contact and delivery details.',limit:'Too many attempts. Please wait before trying again.',
          discount:'This offer changed. Edit your details to check the discount again.',changed:'Your bag or order details changed. Check your bag before trying again.'})[result.error]||'Unable to confirm. Retry with the same details.')
        if(!/^HB-[A-F0-9]{12}$/.test(result.reference))throw Error()
        finish({preview:true,saved:true,link:result.link,reference:result.reference,subtotal:result.subtotal,discount:result.discount})
        return
      }
      const current=await catalogueRows()
      const changed=items.some(i=>{
        const product=current.find(p=>p.id===i.id)
        return !canAddToBag(product)||product.price!==i.price||product.stock<i.qty
      })
      if(changed)return fail('Price or availability changed. Return to your bag to review it.')
      if(!panel.current)return
      finish({preview:true,reference:'HB-'+crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase(),subtotal:subtotal-(discount?.amount||0),discount})
    }catch{fail('Unable to confirm. Retry with the same details.')}
    finally{wait(false)}
  }
  return <>
    <form id="guest-details" className="admin guest" hidden={!!buyer} autoComplete="off" onSubmit={checkDetails}>
      <GuestDetails>
        <label>City or town<input name="city" required maxLength={39}/></label>
        <label>State or region<input name="region" required maxLength={39}/></label>
        {client&&<label>Discount code (optional)<input disabled={busy} value={code} maxLength={24} onChange={e=>typeCode(e.target.value)}/><small>Checked when you review your order.</small></label>}
      </GuestDetails>
    </form>
    {buyer&&<div className="guest" ref={panel} tabIndex={-1}>
      <div className="row"><h3>Review order</h3><button disabled={busy} className="remove" onClick={()=>{review(null);apply(null);fail('')}}>Edit details</button></div>
      <p>{buyer.name}<br/>{buyer.email}<br/>{buyer.phone}</p>
      <h3>Deliver to</h3>
      <p>{buyer.address}<br/>{buyer.city}, {buyer.region}</p>
    </div>}
    <div className="totals">
      <div>Delivery <span>To be confirmed</span></div>
      {discount&&<div>Discount · {discount.code}<span>−{money(discount.amount)}</span></div>}
      <div><strong>Subtotal</strong><strong>{money(subtotal-(discount?.amount||0))}</strong></div>
    </div>
    {error&&<p role="alert">{error}</p>}
    {!buyer&&<button className="button" type="submit" disabled={busy} form="guest-details">Review order</button>}
    {buyer&&<button className="button" onClick={complete} disabled={busy}>{busy?'Checking availability…':hosted&&!staffSandbox?'Place unpaid order':'Complete preview'}</button>}
  </>
}

function GuestDetails({children}){
  return <>
      <h3>Contact details</h3>
      <label>Full name<input name="name" required maxLength={100}/></label>
      <label>Email<input name="email" required type="email" maxLength={254}/></label>
      <label>Phone<input name="phone" required type="tel" minLength={7} maxLength={25}/></label>
      <h3>Delivery</h3>
      {children}
      <label>Delivery address<textarea name="address" required minLength={5} maxLength={400} rows={3}/></label>
  </>
}

function PracticeCheckout({items,subtotal,finish}){
  const {name,whatsapp,instagram}=useBusiness()
  const [zones,setZones]=useState(null)
  const [area,select]=useState('')
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  const zone=zones?.find(z=>z.id===area)
  useEffect(()=>{
    client.from('delivery_areas').select('*').order('name').then(result=>{
      if(result.error)fail('Could not load delivery options. Refresh to try again.')
      else{
        const active=deliveryChoices(result.data,practising)
        setZones(active)

      }
    })
  },[])
  async function submit(event){
    event.preventDefault()
    if(!zone||busy)return
    const buyer=Object.fromEntries(new FormData(event.currentTarget))
    const token=sessionStorage.attempt || crypto.randomUUID()
    sessionStorage.attempt=token
    wait(true)
    fail('')
    try{
      const receipt=checked(await client.rpc('place_test_order',{
        token,cart:items,buyer,area_id:zone.id,quoted_fee:Number(zone.fee)
      }))
      finish(receipt)
    }catch(error){
      if(error.code==='checkout_limit')return fail('Too many attempts. Wait one minute before trying again.')
      fail('Unable to confirm. Check your contact details, stock and delivery fee. Refresh if the price changed.')
    }finally{wait(false)}
  }
  if(!zones)return error?<p role="alert">{error}</p>:null
  if(!zones.length)return <>
    <div className="row"><span>Subtotal</span><strong>{money(subtotal)}</strong></div>
    {practising?<p>Enable Test area under Orders &amp; delivery → Delivery settings to practise checkout.</p>:<>
    <p>Please contact {name} to confirm delivery options for your area.</p>
    <a className="button" href={whatsapp||instagram} target="_blank" rel="noreferrer">Contact {name}</a></>}
  </>
  return <form className="admin guest" onSubmit={submit} autoComplete="off">
    <fieldset disabled={busy}>
      <GuestDetails>
      <label>Delivery area<select value={area} onChange={e=>select(e.target.value)} required>
        <option value="">Choose an area</option>
        {zones.map(z=><option key={z.id} value={z.id}>{z.name} · {money(z.fee)}</option>)}
      </select></label>
      </GuestDetails>
      <Totals subtotal={subtotal} fee={zone?.fee}/>
      {error&&<p role="alert">{error}</p>}
      <button disabled={!zone} className="button">{busy?'Confirming…':'Save order'}</button>
    </fieldset>
  </form>
}

function Totals({subtotal,fee}){
  return <div className="totals">
    <div>Subtotal <span>{money(subtotal)}</span></div>
    <div>Delivery <span>{fee==null?'Select an area':money(fee)}</span></div>
    {fee!=null&&<div><strong>Total</strong><strong>{money(Number(subtotal)+Number(fee))}</strong></div>}
  </div>
}

function AreaForm({zone={},reload}){
  const [busy,wait]=useState(false)
  const [message,show]=useState('')
  async function submit(event){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    const values={name:form.get('area').trim(),fee:Number(form.get('fee'))}
    wait(true)
    try{
      const table=client.from('delivery_areas')
      checked(await (zone.id?table.update({...values,active:form.has('active')}).eq('id',zone.id):table.insert(values)))
      reload('Delivery settings saved.')
    }catch{show('Could not save. Check for duplicate names.')}
    finally{wait(false)}
  }
  return <form className="zoneForm" onSubmit={submit}>
    <h3>{zone.id?zone.name:'Add an area'}</h3>
    <div className="pair">
      <label>Area name<input required name="area" defaultValue={zone.name} maxLength={80}/></label>
      <label>Fee (₦)<input required name="fee" type="number" min="0" max="9999999999.99" step=".01" inputMode="decimal" defaultValue={zone.fee}/></label>
    </div>
    {zone.id&&<label className="toggleArea"><input type="checkbox" name="active" defaultChecked={zone.active}/>Available at checkout</label>}
    <button disabled={busy} className="button secondary">{zone.id?'Save changes':'Add area'}</button>
    {message&&<p role="alert">{message}</p>}
  </form>
}

function EmailPreview({order}){
  const [messages,setMessages]=useState([])
  const [event,choose]=useState(order.fulfilment==='Processing'?'Received':order.fulfilment)
  const [failed,fail]=useState(false)
  const selected=messages.find(m=>m.event===event)
  async function preview(){
    try{
      const result=checked(await client.rpc('preview_updates',{order_key:order.id}))
      setMessages(result)
    }catch{fail(true)}
  }
  return <details onToggle={e=>{if(e.currentTarget.open&&!messages.length)preview()}}>
    <summary>Preview customer emails</summary>
    <small>Sample scenarios only. These messages have no recipient and won’t be sent.</small>
    {failed?<p role="alert">Preview unavailable. Check that your local server is up to date.</p>:
      !selected?<p>Loading…</p>:<>
        <label>Example email<select value={event} onChange={e=>choose(e.target.value)}>
          {messages.map(m=><option key={m.event} value={m.event}>{m.event==='Received'?'Payment confirmed':m.event}</option>)}
        </select></label>
        <iframe title="Customer email preview" style={{width:'100%',height:580,border:0}}
          sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={selected.html}/>
      </>}
  </details>
}

function LocalInbox({orders,low}){
  const [open,select]=useState('')
  const [message,setMessage]=useState(null)
  const notices=orders.filter(o=>o.payment==='test').flatMap(order=>
    order.order_events.filter(e=>['Shipped','Delivered','Cancelled'].includes(e.status))
      .map(e=>({...e,key:order.id+e.status,order}))
  ).sort((a,b)=>b.created_at.localeCompare(a.created_at))
  useEffect(()=>{
    if(!open)return
    const item=notices.find(n=>n.key===open)
    if(!item)return
    let active=true
    client.rpc('local_notice',{order_key:item.order.id,event:item.status})
      .then(({data})=>{if(active)setMessage(data||false)})
      .catch(()=>{if(active)setMessage(false)})
    return ()=>{active=false}
  },[open,orders])
  return <section className="localInbox">
    <h2>Local inbox</h2>
    <details><summary>Low stock · {low.length} active alerts</summary>
      <small>Owner preview · Published pieces at or below your dashboard warning level.</small>
      {low.map(p=><div className="lineItem" key={p.id}><span>{p.name}</span><strong>{p.stock} left</strong></div>)}
    </details>
    <p>Shipping, delivery and cancellation messages appear here when you change an order. No customer email is sent.</p>
    {!notices.length&&<small>No order updates yet.</small>}
    {notices.map(n=><div key={n.key}>
      <button className="orderRow" aria-expanded={open===n.key} onClick={()=>{
        setMessage(null);select(open===n.key?'':n.key)
      }}>
        <span><strong>{n.status}</strong><small>{n.order.reference}</small></span>
        <small>{date(n.created_at)}</small><ChevronRight size={16}/>
      </button>
      {open===n.key&&(message===false?<p role="alert">Message unavailable. The tracking link may have expired.</p>:
        !message?<p role="status">Loading…</p>:<>
          <iframe title={n.status+' email'} sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={message.html}/>
          <a className="inline" href={'#admin/orders/'+n.order.reference}>View order <ChevronRight size={16}/></a>
        </>)}
    </div>)}
  </section>
}

function Detail({order:o,back,reload,owner}){
  const [link,setLink]=useState('')
  useEffect(()=>{
    let active=true
    client.rpc('owner_tracking_link',{order_key:o.id}).then(({data})=>{
      if(active&&/^[a-f0-9]{64}$/.test(data))setLink('#track/'+data)
    })
    return ()=>{active=false}
  },[o.id])
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  const [tracking,setTracking]=useState('')
  const [courier,setCourier]=useState('')
  const destination=next[o.fulfilment]
  const currentEvent=o.order_events.find(e=>e.status===o.fulfilment)
  const canRetry=currentEvent && Date.now()-Date.parse(currentEvent.created_at)<23*3600000 &&
    (currentEvent.notice==='failed'||(currentEvent.notice==='sending'&&Date.now()-Date.parse(currentEvent.claimed_at)>60000))
  async function advance(status,action='advance'){
    if(o.preview_only&&action==='advance'&&status==='Shipped'&&(!tracking.trim()||!courier.trim()))
      return fail('Enter a test courier and tracking number.')

    if(action==='advance'&&status==='Cancelled'&&!window.confirm(o.preview_only?'Cancel this unpaid order? Stock will stay unchanged.':'Cancel '+o.reference+' and return its stock? Sold-out pieces will stay hidden until republished.'))return
    wait(true)
    try{
      if(o.preview_only){
        const {data:{session}}=await client.auth.getSession()
        if(!session)throw Error()
        const response=await fetch('/api/fulfil',{
          method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
          body:JSON.stringify({action,id:o.id,expected:o.fulfilment,destination:status,courier,tracking})
        })
        if(!response.ok)throw Error()
        const {notice}=await response.json()
        reload(o.reference+' · '+status+(notice==='unknown'?' · Refresh to check the email status.':''))
        return
      }
      checked(await client.rpc('advance_order',{order_key:o.id,expected:o.fulfilment,destination:status,tracking_code:tracking}))
      reload(o.reference+' · '+status)
    }catch{fail('Could not confirm the update. Refresh the order before retrying.')}
    finally{wait(false)}
  }
  return <div className="orderDetail">
    <button className="inline orderBack" onClick={back}><ArrowLeft size={16}/> All orders</button>
    <h2>{o.reference}</h2>
    <small>{date(o.created_at)}</small>
    <div className="orderStats"><div>Payment<strong>{o.preview_only?'Unpaid':'Test · no charge'}</strong></div><div>Delivery<strong>{o.fulfilment}</strong></div></div>
    <h3>Items</h3>
    {o.order_items.map(i=><div className="lineItem" key={i.product_id}>
      <span>{i.name}<small>{i.quantity} × {money(i.unit_price)}</small></span>
      <strong>{money(i.quantity*i.unit_price)}</strong>
    </div>)}
    {o.discount_amount>0&&<p>Discount · {o.discount_code} −{money(o.discount_amount)}</p>}
    {o.preview_only?<p>Subtotal {money(o.subtotal)} · Delivery to be confirmed. No stock reserved. Do not ship.</p>:<Totals subtotal={o.subtotal} fee={o.delivery_fee}/>}
    <PrintOrder order={o}/>
    <h3>Deliver to</h3>
    <p>{o.customer}<br/>{o.phone}<br/>{o.email}</p>
    <p>{o.address}<br/>{o.area}</p>
    <h3>Order history</h3>
    {[...o.order_events].sort((a,b)=>a.created_at.localeCompare(b.created_at)).map(e=>
      <div key={e.status} className="lineItem"><span>{e.status}</span><small>{date(e.created_at)}</small></div>)}
    {o.tracking&&<p>{o.courier||'Tracking reference'} · {o.tracking}</p>}
    {link&&<a className="button secondary" href={link} target="_blank" rel="noreferrer">View customer tracking</a>}
    {owner&&<><h3>Owner email</h3>
    <p>{!mailEnabled?'Preview only · Sending disabled':({
      pending:'Queued · Refresh to check progress',
      sending:'Sending · Refresh to check progress',
      accepted:'Accepted by Resend · Check your inbox',
      failed:'Email failed · '+(o.owner_alerts?.failure||'Check Resend logs'),
      skipped:'Skipped · Order cancelled'
    })[o.owner_alerts?.state]||'No email scheduled'}</p>
    <h3>Customer receipt</h3>
    {o.preview_only&&<p>Check the receipt result in Vercel logs using this reference. With the test sender, only the configured inbox can receive it.</p>}
    <p>Payment confirmation requires verified payment.</p>
    {testOrders&&link&&<EmailPreview order={o}/>}</>}
    {error&&<p role="alert">{error}</p>}
    {o.preview_only&&<>
      <p>Test fulfilment only. No stock changes or real shipments. Test updates go only to the configured inbox when the buyer email matches.</p>
      {o.order_events.filter(e=>e.notice).map(e=><p key={e.status}>{e.status} email · {({accepted:'Accepted by Resend',failed:'Failed',sending:'Pending confirmation',skipped:'Skipped'})[e.notice]}</p>)}
      {canRetry&&<button className="button secondary" disabled={busy} onClick={()=>advance(o.fulfilment,'retry')}>Retry test email</button>}
      {destination==='Shipped'&&<label>Test courier<input maxLength={60} value={courier} onChange={e=>setCourier(e.target.value)}/></label>}
    </>}
    {destination==='Shipped'&&<label>{o.preview_only?'Test tracking number':'Tracking reference (optional)'}<input value={tracking} maxLength={100} onChange={e=>setTracking(e.target.value)}/></label>}
    {destination&&<button className="button" disabled={busy} onClick={()=>advance(destination)}>{o.preview_only?'Simulate · '+destination:labels[destination]}</button>}
    {['Received','Processing'].includes(o.fulfilment)&&<button className="danger" disabled={busy} onClick={()=>advance('Cancelled')}>Cancel order</button>}
  </div>
}

async function allOrders(){
  const rows=[]
  const fields=hosted?'*,order_items(*),order_events(*),owner_alerts(state,failure)':'*,order_items(*),order_events(*)'
  for(;;){
    let query=client.from('orders').select(fields).order('created_at',{ascending:false}).order('id')
    if(hosted)query=query.range(rows.length,rows.length+499)
    const page=checked(await query)
    rows.push(...page)
    if(!hosted||page.length<500)return rows
  }
}

export default function Orders({back,reference,owner}){
  const {threshold}=useBusiness()
  const [tab,setTab]=useState('Orders')
  const [data,setData]=useState(null)
  const [revision,refresh]=useState(0)
  const [filter,filterBy]=useState('All')
  const [query,search]=useState('')
  const [message,show]=useState('')
  function reload(text=''){show(text);setData(null);refresh(n=>n+1)}
  useEffect(()=>{
    let active=true
    Promise.all([
      allOrders(),
      client.from('delivery_areas').select('*').order('name').then(checked),
      client.from('products').select('id,name,published,stock,price,demo,archived').then(checked)
    ]).then(([orders,zones,products])=>{
      if(active)setData({orders,zones,products,low:products.filter(p=>p.published&&!p.archived&&!p.demo&&!isPlaceholder(p.name)&&p.stock>0&&p.stock<=threshold)})
    }).catch(()=>{if(active)show('Unable to load orders. Check database setup and refresh.')})
    return ()=>{active=false}
  },[revision,threshold])
  const {orders=[],zones=[],products=[],low=[]}=data||{}
  const current=orders.find(o=>o.reference===reference)
  function list(){location.hash='admin/orders';show('')}
  const matches=orders.filter(o=>(filter==='All'||o.fulfilment===filter)&&
    [o.customer,o.reference,o.email,o.phone].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <div className="orders">
    <div className="row"><button className="inline" onClick={back}><ArrowLeft size={16}/> Products</button>
      <button onClick={()=>reload()}>Refresh</button></div>
    <small>{mailEnabled?'Test orders · Check email status inside each order':'Test orders · No charges or emails'}</small>
    {message&&<p role="status">{message}</p>}
    {!data?!message&&<p>Loading…</p>:current?
      <Detail owner={owner} key={current.id+current.fulfilment} order={current} reload={reload} back={list}/>:reference?<section>
        <h2>Order unavailable</h2>
        <p>This order could not be found. Check the reference and try again.</p>
        <button className="button" onClick={list}>All orders</button>
      </section>:<>
      <div className="orderTabs">{(owner?['Orders','Overview','Customers',...(testOrders?['Local inbox']:[]),'Delivery settings']:['Orders','Customers']).map(t=>
        <button key={t} aria-pressed={tab===t} onClick={()=>{setTab(t);show('')}}>{t}</button>)}</div>
      {tab==='Overview'?<BusinessOverview orders={orders} products={products} money={money}/>:tab==='Local inbox'&&testOrders?<LocalInbox orders={orders} low={low}/>:tab==='Customers'?<Customers orders={orders}/>:tab==='Delivery settings'?<>
        <h2>Delivery settings</h2>
        <p>Fees apply to new checkouts only. Uncheck an area to hide it.</p>
        {zones.map(z=><AreaForm key={z.id} zone={z} reload={reload}/>)}
        <AreaForm reload={reload}/>
      </>:<>
        <h2>Orders</h2>
        <div className="orderStats">
          <div>New orders<strong>{orders.filter(o=>o.fulfilment==='Received').length}</strong></div>
          {owner&&<div>Test value · active<strong>{money(orders.filter(o=>!['Cancelled','Delivered'].includes(o.fulfilment)).reduce((v,o)=>v+Number(o.total),0))}</strong></div>}
        </div>
        <details><summary>Low stock · {low.length} with {threshold} or fewer left</summary>
          {low.map(p=><p key={p.id}>{p.name} · {p.stock} left</p>)}</details>
        <label>Find an order<input type="search" placeholder="Reference or customer" value={query} onChange={e=>search(e.target.value)}/></label>
        <div className="stockFilters">{['All','Received','Processing','Shipped','Delivered','Cancelled'].map(f=>
          <button key={f} aria-pressed={filter===f} onClick={()=>filterBy(f)}>{f}</button>)}</div>
        {!matches.length&&<p>{orders.length?'No matching orders.':'No orders yet. Complete a test checkout to see it here.'}</p>}
        {matches.map(o=><button key={o.id} className="orderRow" onClick={()=>{location.hash='admin/orders/'+o.reference}}>
          <span><strong>{o.reference}</strong><small>{o.customer}</small><small>{date(o.created_at)}</small></span>
          <span>{money(o.total)}<small>{o.preview_only?'Unpaid · ':''}{o.fulfilment}</small></span><ChevronRight size={16}/>
        </button>)}
      </>}
    </>}
  </div>
}
