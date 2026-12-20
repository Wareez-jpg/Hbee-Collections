import React,{useEffect,useRef,useState} from 'react'
import {Images,ArrowLeft} from 'lucide-react'
import {collections} from './collections'
import {purities} from './attributes'
import {preparePhoto} from './productStore'
import {saveBatch} from './bulkStore'
import {categoriesFor,draft,groupDrafts,validate} from './bulk'
import Measurements from './Measurements'

async function limited(promise,seconds){
  let timer
  try{return await Promise.race([promise,new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error('Timed out')),seconds*1000)
  })])}finally{clearTimeout(timer)}
}

function Card({row:d,rows,index,update,remove,merge,split}){
  const [view,show]=useState(0)
  const photo=d.photos[view]||d.photos[0]
  const change=values=>update({...d,...values,selected:false})
  const problem=validate(d,true)
  return <article className="batchCard">
    <div className="batchTitle"><strong>{index+1} · {d.product_code}</strong>
      <button type="button" onClick={remove}>Remove</button>
    </div>
    <div className="batchReview">
      <div className="batchSource">
        <a href={photo.url} target="_blank" rel="noreferrer" aria-label="Enlarge photo">
          <img src={photo.url} alt={'Photo '+(view+1)+' for '+d.product_code}/>
        </a>
        {d.photos.length>1&&<>
          <div className="angleList">{d.photos.map((p,i)=><button key={p.path} type="button"
            aria-label={'View angle '+(i+1)} aria-pressed={p===photo} onClick={()=>show(i)}><img src={p.url} alt=""/></button>)}</div>
          <button type="button" className="inline" onClick={()=>{split(photo);show(0)}}>Separate this photo</button>
        </>}
        <div className="labelText"><strong>Text on photo</strong>
          <p>{photo.text||'No readable text. Fill in the details manually.'}</p>
        </div>
      </div>
      <div className="batchFields">
        <label>Product name<input maxLength={100} value={d.name} onChange={e=>change({name:e.target.value})}/></label>
        <label>Collection<select value={d.collection} onChange={e=>{
          const collection=e.target.value
          change({collection,purity:'',category:categoriesFor(collection).includes(d.category)?d.category:''})
        }}><option value="">Unconfirmed</option>{collections.map(g=><option value={g.id} key={g.id}>{g.title}</option>)}</select></label>
        <div className="pair">
          <label>Category<select value={d.category} onChange={e=>change({category:e.target.value,weight_g:'',weight_basis:'',length_value:'',length_unit:''})}>
            <option value="">Choose</option>{categoriesFor(d.collection).map(c=><option key={c}>{c}</option>)}
          </select></label>
          {d.collection!=='silver'&&<label>Gold purity<select value={d.purity} onChange={e=>change({purity:e.target.value})}>
            <option value="">Unconfirmed</option>{purities[d.collection]?.map(k=><option value={k} key={k}>{k.toUpperCase()}</option>)}
          </select></label>}
        </div>
        <Measurements value={d} change={change}/>
        {d.warnings.length>0&&<small>{d.warnings.join(' ')}</small>}
        <div className="pair">
          <label>Price (₦)<input inputMode="decimal" value={d.price} placeholder="On request" onChange={e=>change({price:e.target.value})}/></label>
          <label>Stock<input inputMode="numeric" value={d.stock} placeholder="Enter quantity" onChange={e=>change({stock:e.target.value})}/></label>
        </div>
      </div>
    </div>
    {rows.length>1&&<label>Group as another angle of<select value="" onChange={e=>merge(e.target.value)}>
      <option value="">Keep separate</option>{rows.map((r,i)=>r!==d&&<option key={r.product_code} value={r.product_code}>{i+1} · {r.name||r.product_code}</option>)}
    </select></label>}
    <label className="batchCheck"><input type="checkbox" checked={d.selected} disabled={!!problem}
      onChange={e=>update({...d,selected:e.target.checked})}/>Reviewed · Select to publish</label>
    {problem&&<small>{problem}</small>}
  </article>
}

export default function BulkAdd({finish}){
  const [rows,set]=useState([])
  const [status,report]=useState('')
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const urls=useRef(new Set())
  const alive=useRef(true)
  const worker=useRef()
  useEffect(()=>{
    alive.current=true
    return ()=>{
      alive.current=false
      worker.current?.terminate()
      urls.current.forEach(url=>URL.revokeObjectURL(url))
    }
  },[])
  useEffect(()=>{
    if(!rows.length&&!busy)return
    const warn=e=>{e.preventDefault();e.returnValue=''}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[rows.length,busy])
  const count=rows.reduce((n,r)=>n+r.photos.length,0)
  const selected=rows.filter(d=>d.selected).length
  async function add(e){
    const files=Array.from(e.target.files)
    e.target.value=''
    if(!files.length||busy)return
    if(count+files.length>20)return fail('Select up to 20 photos per batch.')
    wait(true);fail('')
    const failed=[]
    try{
      report('Starting text recognition…')
      try{
        const module=await import('./photoReader')
        const pending=module.reader()
        try{worker.current=await limited(pending,30)}
        catch{pending.then(w=>w.terminate()).catch(()=>{})}
      }catch{/* Manual entry remains available offline. */}
      for(const [i,source] of files.entries()){
        if(!alive.current)break
        report('Reading photo '+(i+1)+' of '+files.length)
        let file,text=''
        try{file=await preparePhoto(source)}catch{failed.push(source.name);continue}
        if(worker.current){
          try{text=(await limited(worker.current.recognize(file),20)).data.text.trim().slice(0,2000)}
          catch{worker.current.terminate();worker.current=null}
        }
        if(!alive.current)break
        const url=URL.createObjectURL(file)
        urls.current.add(url)
        const row=draft({file,text,url,path:crypto.randomUUID()+'.jpg'})
        set(old=>[...old,row])
      }
      if(failed.length)fail('Could not open '+failed.join(', ')+'. Try exporting as JPEG under 20 MB.')
    }finally{
      worker.current?.terminate();worker.current=null
      wait(false);report('')
    }
  }
  async function save(publish){
    if(busy||!rows.length)return
    for(const [i,row] of rows.entries()){
      const problem=validate(row,publish&&row.selected)
      if(problem)return fail('Item '+(i+1)+' · '+problem)
    }
    const n=publish?selected:0
    if(publish&&(!n||!window.confirm('Publish '+n+' selected and save '+(rows.length-n)+' as drafts?')))return
    wait(true);fail('')
    try{
      await saveBatch(rows,publish,report)
      finish(n+' published · '+(rows.length-n)+' saved as drafts.')
    }catch{
      fail('Could not confirm the batch. Check Products for these codes before retrying. Your entries are still here.')
    }finally{wait(false);report('')}
  }
  return <section className="bulk">
    <button className="inline" disabled={busy} onClick={()=>{if(!count||confirm('Discard this unsaved batch?'))finish('')}}><ArrowLeft size={18}/>Products</button>
    <h2>Bulk Add from Photos</h2>
    <p>Choose up to 20 photos. Each starts as a private draft. Group angles before editing and check every suggestion.</p>
    <label className="button filePick"><Images size={19}/>{count?'Add more photos':'Choose photos'}
      <input type="file" aria-label="Choose photos" disabled={busy||count>=20} multiple accept="image/*" onChange={add}/>
    </label>
    <small>Blank prices show “Price on request”. Text is read on this device. Photos upload only when you save. Enter prices and stock yourself.</small>
    <div role="status">{status|| (count?rows.length+' products · '+count+' photos':'')}</div>
    <fieldset disabled={busy}>
      {rows.map((r,i)=><Card key={r.product_code} row={r} index={i} rows={rows}
        update={next=>{fail('');set(rows.map(x=>x===r?next:x))}}
        remove={()=>{if(confirm('Remove this draft and its photos from the batch?')){
          r.photos.forEach(p=>{URL.revokeObjectURL(p.url);urls.current.delete(p.url)})
          set(rows.filter(x=>x!==r))
        }}}
        merge={target=>{if(target&&confirm('Keep the destination product’s details and move these photos to it?'))set(groupDrafts(rows,r.product_code,target))}}
        split={photo=>set([...rows.map(x=>x===r?{...r,selected:false,photos:r.photos.filter(p=>p!==photo)}:x),draft(photo)])}
      />)}
    </fieldset>
    {!count&&error&&<p role="alert">{error}</p>}
    {!!count&&<div className="batchSave">
      {error&&<small role="alert">{error}</small>}
      <small role="status">{status||selected+' selected · Unselected products stay in drafts'}</small>
      <button disabled={busy} className="button secondary" onClick={()=>save(false)}>Save all drafts</button>
      <button disabled={busy||!selected} className="button" onClick={()=>save(true)}>Publish ({selected})</button>
    </div>}
  </section>
}
