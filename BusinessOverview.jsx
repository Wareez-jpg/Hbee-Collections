import React from 'react'
import {useBusiness} from './BusinessSettings'
import {SalesExport} from './Reports.jsx'
import {overview} from './business'

export default function BusinessOverview({orders,products,money}){
  const {threshold}=useBusiness()
  const {previewCount,requested,total,tests,completed,revenue,missingDate,sellers,inventory}=overview(orders,products,new Date(),threshold)
  return <section className="business">
    <h2>Business overview</h2>
    <div className="orderStats">
      <div>Non-test orders<strong>{total}</strong></div>
      <div>Completed sales<strong>{completed}</strong></div>
    </div>
    <small>{tests} test {tests===1?'order excluded':'orders excluded'}. Completed sales are paid and delivered.</small>
    <h3>Sales revenue</h3>
    <small>By delivery date on this device. Weeks start on Monday. Delivery fees are excluded.</small>
    {revenue.map(r=><div className="lineItem" key={r.label}><span>{r.label}</span><strong>{money(r.amount)}</strong></div>)}
    {!!missingDate&&<p role="alert">Check delivery dates for {missingDate} sales excluded from these totals.</p>}
    <SalesExport orders={orders} money={money}/>
    <h3>Best sellers</h3>
    {sellers.length?sellers.map(p=><div className="lineItem" key={p.id}><span>{p.name}</span><strong>{p.units} sold</strong></div>):
      <p>Top pieces will appear here after the first completed sale.</p>}
    <h3>Inventory</h3>
    {previewCount>0&&<p>{requested} {requested===1?'piece':'pieces'} requested in {previewCount} open preview {previewCount===1?'order':'orders'}. Unpaid previews leave stock unchanged.</p>}
    <div className="orderStats">
      <div>Pieces on hand<strong>{inventory.units}</strong></div>
      <div>Retail value<strong>{money(inventory.value)}</strong></div>
    </div>
    <small>Includes drafts at listed prices. Archived and practice pieces are excluded.</small>
    {inventory.unpriced>0&&<p>{inventory.unpriced} unpriced {inventory.unpriced===1?'piece is':'pieces are'} excluded from the value.</p>}
    <details><summary>Low stock · {inventory.low.length} with {threshold} or fewer left</summary>
      {inventory.low.map(p=><div className="lineItem" key={p.id}><span>{p.name}</span><strong>{p.stock} left</strong></div>)}
    </details>
  </section>
}
