import {isPlaceholder} from './storefront'
import React,{useState,useEffect} from 'react'
import {Check,Package,Truck,RefreshCw} from 'lucide-react'
import {client,checked} from './productStore'
import {useBusiness} from './BusinessSettings'
import {money} from './Orders'
import './tracking.css'

const titles={
  Received:'We received your order',Processing:'We’re preparing your order',
  Shipped:'Your order is on its way',Delivered:'Your order was delivered',Cancelled:'Your order was cancelled'
}
const stages=['Received','Processing','Shipped','Delivered']
const when=at=>new Date(at).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})

export default function Tracking({token}){
  const {name,whatsapp,instagram}=useBusiness()
  const [order,setOrder]=useState()
  const [error,setError]=useState(false)
  const [notice,notify]=useState('')
  async function copyLink(){
    try{
      await navigator.clipboard.writeText(location.href)
      notify('Link copied. Keep it private.')
    }catch{notify('Copy the address from your browser to save this link.')}
  }
  const [revision,reload]=useState(0)
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    let active=true,loading=false
    async function load(){
      if(!/^[a-f0-9]{64}$/.test(token)){setOrder(null);return}
      if(loading)return
      loading=true;setBusy(true)
      try{
        const data=checked(await client.rpc('track_order',{link_token:token}))
        if(active){setOrder(data);setError(false)}
      }catch{if(active)setError(true)}
      finally{loading=false;if(active)setBusy(false)}
    }
    load()
    const refresh=()=>{if(!document.hidden)load()}
    const timer=setInterval(refresh,30000)
    window.addEventListener('focus',refresh)
    return ()=>{active=false;clearInterval(timer);window.removeEventListener('focus',refresh)}
  },[token,revision])
  const practice=order?.items?.some(item=>isPlaceholder(item.name))
  const history=order?.history||[]
  const steps=order?.fulfilment==='Cancelled'?history.map(e=>e.status):stages
  return <main className="tracking wrap narrow">
    {error?<p role="alert">We couldn’t refresh this order. Please try again.</p>:
      order===undefined?<p role="status">Looking up your order…</p>:
      !order?<><h2>Tracking link unavailable</h2><p>This link may have expired. Contact {name} with your order reference.</p></>:
      <>

        <div className="trackSeal">{order.fulfilment==='Shipped'?<Truck/>:<Package/>}</div>
        <h2 aria-live="polite">{order.payment==='test'?'Order summary':titles[order.fulfilment]}</h2>
        <p>Order <strong>{order.reference}</strong></p>
        <button className="button" onClick={copyLink}>Copy tracking link</button>
        <p role="status">{notice||'Save this private link to check your order later.'}</p>
        <section>
          {order.preview&&<p>Unpaid preview. Delivery updates are simulated. No parcel will be sent.</p>}
          <h3>Delivery progress</h3>
          <ol>{steps.map(status=>{
            const event=history.find(e=>e.status===status)
            const current=status===order.fulfilment
            return <li key={status} aria-current={current?'step':undefined} className={event?'reached':''}>
              <span>{event&&<Check size={16}/>}</span>
              <div><strong>{status==='Received'?(order.payment==='test'?'Order saved':order.payment==='paid'?'Order confirmed':'Order received'):status}</strong>
                <small>{event?when(event.at):'Pending'}</small></div>
            </li>
          })}</ol>
          {order.tracking&&<p>{order.courier||'Courier'} tracking number<br/><strong>{order.tracking}</strong></p>}
        </section>
        {!practice&&<section>
          <h3>Order details</h3>
          {order.items?.map((item,i)=><p key={i}>{item.name} × {item.quantity}</p>)}
          <div className="row"><span>Delivery</span>{order.preview?'To be confirmed':money(order.delivery_fee)}</div>
          {order.discount_amount>0&&<p className="row">Discount <strong>−{money(order.discount_amount)}</strong></p>}
          <p className="row"><strong>{order.preview?'Subtotal':'Order total'}</strong><strong>{money(order.total)}</strong></p>
          {order.payment==='test'&&<p>Payment · No charge</p>}
        </section>}
      </>}
    {(order||error)&&<button className="inline" disabled={busy} onClick={()=>reload(n=>n+1)}><RefreshCw size={16}/>{busy?'Refreshing…':'Refresh status'}</button>}
    <p><a href="#shop">Back to shop</a></p>
    <p>Need help? <a href={whatsapp||instagram} rel="noreferrer">Contact {name}</a></p>
  </main>
}
