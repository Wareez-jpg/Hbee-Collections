import React,{useEffect,useState} from 'react'
import {createPortal,flushSync} from 'react-dom'
import {useBusiness} from './BusinessSettings'
import {isPaid,isPreview,paymentLabel,reportRows,reportCsv} from './reports'
import './reports.css'

export function SalesExport({orders,money}){
  const {name}=useBusiness()
  const [preview,setPreview]=useState(false)
  const [from,start]=useState('')
  const [to,end]=useState('')
  const invalid=from&&to&&from>to
  const rows=reportRows(orders,preview,from,to)
  const total=rows.reduce((sum,{order})=>sum+Math.round(Number(order.subtotal)*100),0)/100
  function download(){
    const blob=new Blob([reportCsv(rows,preview)],{type:'text/csv;charset=utf-8'})
    const a=document.createElement('a')
    a.href=URL.createObjectURL(blob)
    a.download=[name.replace(/[^\p{L}\p{N}-]+/gu,'-'),preview?'test-orders':'sales',from||'start',to||'latest'].join('-')+'.csv'
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  return <section className="salesExport">
    <h3>Export reports</h3>
    <label>Report<select value={preview?'test':'sales'} onChange={e=>setPreview(e.target.value==='test')}>
      <option value="sales">Completed sales</option>
      <option value="test">Test orders · unpaid</option>
    </select></label>
    <small>{preview?'By order date. Test values are excluded from revenue.':'Paid and delivered orders by delivery date.'} Leave both dates blank for all dates.</small>
    <div className="pair">
      <label>From<input type="date" value={from} onChange={e=>start(e.target.value)}/></label>
      <label>Through<input type="date" value={to} onChange={e=>end(e.target.value)}/></label>
    </div>
    {invalid?<p role="alert">The end date must be on or after the start date.</p>:
      <p role="status">{rows.length?rows.length+' orders · '+(preview?'Test value ':'Merchandise sales ')+money(total):
        preview?'No matching test orders.':'No completed sales yet for these dates. Choose Test orders to try an export.'}</p>}
    <button className="button" disabled={!rows.length||!!invalid} onClick={download}>Download CSV</button>
  </section>
}

const amount=new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN'})
const stamp=value=>new Date(value).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Lagos'})+' WAT'
export function PrintOrder({order:o}){
  const shop=useBusiness()
  const [kind,select]=useState('')
  useEffect(()=>{
    const clear=()=>select('')
    window.addEventListener('afterprint',clear)
    return ()=>window.removeEventListener('afterprint',clear)
  },[])
  const paid=isPaid(o)
  function print(doc){
    flushSync(()=>select(doc))
    window.print()
  }
  const invoice=paid?'Invoice':'Pro forma invoice'
  const receipt=paid?'Payment receipt':'Order acknowledgement'
  return <>
    <div className="printActions">
      <button className="button secondary" onClick={()=>print(invoice)}>Print invoice</button>
      <button className="button secondary" onClick={()=>print(receipt)}>{paid?'Print receipt':'Print order receipt'}</button>
    </div>
    {!paid&&<small>Unpaid orders receive an order acknowledgement. Payment receipts require verified payment.</small>}
    {kind&&createPortal(<article className="orderPaper">
      <header><div><strong>{shop.name}</strong><br/>{shop.phone}<br/>{shop.email}</div>
        <div><h1>{kind}</h1>{o.reference}</div></header>
      <p className="paperStatus">{paymentLabel(o)} · {o.fulfilment}</p>
      {!paid&&<p><b>Not proof of payment.</b> {isPreview(o)&&'For testing only. No payment was taken. Do not dispatch.'}</p>}
      <p>Ordered {stamp(o.created_at)}<br/>Printed {stamp(Date.now())}</p>
      <h2>Customer</h2>
      <p>{o.customer}<br/>{o.address}, {o.area}</p>
      <table><thead><tr><th>Piece</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead>
        <tbody>{o.order_items.map(i=><tr key={i.product_id}><td>{i.name}</td><td>{i.quantity}</td>
          <td>{amount.format(i.unit_price)}</td><td>{amount.format(i.quantity*i.unit_price)}</td></tr>)}</tbody>
      </table>
      <section>{o.discount_amount>0&&<p>Discount · {o.discount_code} −{amount.format(o.discount_amount)}</p>}<p>Subtotal · {amount.format(o.subtotal)}</p>
        <p>Delivery · {o.preview_only?'To be confirmed':amount.format(o.delivery_fee)}</p>
        <strong>{o.preview_only?'Final total pending delivery quote':'Total · '+amount.format(o.total)}</strong>
        {paid&&<p>Paid · {amount.format(o.total)}</p>}
      </section>
    </article>,document.body)}
  </>
}
