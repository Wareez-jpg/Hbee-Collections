import React,{useEffect,useState} from 'react'
import {client,checked} from './productStore'
import {customers} from './business'

export default function Customers({orders}){
  const [flags,setFlags]=useState([])
  const [busy,wait]=useState(true)
  const [error,fail]=useState(false)
  const [filter,setFilter]=useState('All')
  const [query,search]=useState('')
  useEffect(()=>{
    let active=true
    client.rpc('followups',{}).then(checked).then(data=>{
      if(active){setFlags(data);wait(false)}
    }).catch(()=>{if(active)fail(true)})
    return ()=>{active=false}
  },[])
  async function toggle(record){
    wait(true)
    fail(false)
    try{
      setFlags(checked(await client.rpc('followups',{
        order_key:record.latest.id,flag:!flags.includes(record.key)
      })))
    }catch{fail(true)}
    finally{wait(false)}
  }
  const records=customers(orders)
  const buyers=records.filter(r=>r.sales>0)
  const returning=buyers.filter(r=>r.sales>1)
  const matches=records.filter(r=>{
    if(filter==='Returning'&&r.sales<2)return false
    if(filter==='Follow up'&&!flags.includes(r.key))return false
    return r.orders.some(o=>[o.customer,o.phone,o.email,o.reference].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  })
  return <section>
    <h2>Customers</h2>
    <div className="orderStats">
      <div>Buyers<strong>{buyers.length}</strong></div>
      <div>Returning<strong>{returning.length}</strong></div>
    </div>
    <small>Grouped by checkout email. Returning buyers have at least two paid, delivered orders. Test records are excluded from both counts.</small>
    <label>Find a customer<input autoComplete="off" type="search" placeholder="Name, phone, email or order" value={query} onChange={e=>search(e.target.value)}/></label>
    <div className="stockFilters">{['All','Returning','Follow up'].map(f=>
      <button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f}</button>)}</div>
    {error&&<p role="alert">Could not sync follow-ups. Refresh to try again.</p>}
    {!matches.length&&<p>No customers to show.</p>}
    {matches.map(r=><details key={r.key}>
      <summary>{r.latest.customer}{r.test?' · Test':r.sales>1?' · Returning':''}{flags.includes(r.key)?' · Follow up':''}
        <small>{r.latest.email}</small>
      </summary>
      <p>{r.latest.phone} · {r.orders.length} {r.orders.length===1?'order':'orders'}</p>
      <button disabled={busy} className="button secondary" onClick={()=>toggle(r)}>
        {flags.includes(r.key)?'Clear follow-up':'Mark for follow-up'}
      </button>
      {r.orders.map(o=><a key={o.id} className="orderRow" href={'#admin/orders/'+o.reference}>
        <span>{o.reference}<small>{new Date(o.created_at).toLocaleDateString('en-GB')}</small></span>
        <span>{o.fulfilment} →</span>
      </a>)}
    </details>)}
  </section>
}
