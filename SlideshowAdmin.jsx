import React,{useState,useEffect} from 'react'
import {ArrowLeft,ArrowUp,ArrowDown,Plus,Trash2} from 'lucide-react'
import {SlidePhoto} from './Hero'
import {preparePhoto} from './productStore'
import {readShow,saveShow} from './slideshow'

export default function SlideshowAdmin({back}){
  const [saved,setSaved]=useState(null)
  const [entries,setEntries]=useState([])
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [message,setMessage]=useState('')
  const dirty=saved && entries.map(e=>e.key).join(',')!==saved.slides.join(',')
  function load(show){
    setSaved(show)
    setEntries(show.slides.map(key=>({key})))
  }
  useEffect(()=>{
    let active=true
    readShow().then(show=>{if(active)load(show)})
      .catch(()=>{if(active)setError('Unable to load the slideshow. Check the homepage migration and connection.')})
    return ()=>{active=false}
  },[])
  function change(next){
    setEntries(next)
    setMessage('')
    setError('')
  }
  async function choose(event,index){
    const input=event.target
    const files=Array.from(input.files)
    input.value=''
    if(!files.length)return
    if(index===undefined && files.length+entries.length>10)return setError('Choose up to 10 photos in total.')
    setBusy(true)
    try{
      const additions=[]
      for(const file of files)additions.push({key:crypto.randomUUID()+'.jpg',file:await preparePhoto(file)})
      const next=entries.slice()
      next.splice(index??next.length,index===undefined?0:1,...additions)
      change(next)
    }catch{setError('Choose JPEG, PNG or WebP photos up to 20 MB each.')}
    finally{setBusy(false)}
  }
  function move(index,by){
    const next=entries.slice()
    const [item]=next.splice(index,1)
    next.splice(index+by,0,item)
    change(next)
  }
  async function save(){
    setBusy(true)
    setError('')
    try{
      const result=await saveShow(saved,entries)
      load(result.saved)
      setMessage('Slideshow saved. '+(result.warning||''))
    }catch{setError('Could not confirm the save. Refresh to check for newer changes before retrying.')}
    finally{setBusy(false)}
  }
  function leave(){
    if(!dirty||window.confirm('Discard unsaved slideshow changes?'))back()
  }
  return <section className="slideEditor">
    <button className="inline" disabled={busy} onClick={leave}><ArrowLeft size={18}/> Products</button>
    <h2>Homepage slideshow</h2>
    <p>Use up to 10 photos. The first one opens the homepage. Changes appear when you save.</p>
    {saved?<fieldset disabled={busy}>
      <p role="status">{entries.length===1?'One photo shows as a still image. Add another approved photo to start the slideshow.':entries.length+' photos · Changes every 5.5 seconds. Visitors can pause or swipe.'}</p>
      {entries.length<10&&!entries.some(e=>e.key==='cover')&&
        <button type="button" className="inline" onClick={()=>change([{key:'cover'},...entries])}>Restore original cover</button>}
      {entries.length<10&&<label className="button filePick"><Plus size={18}/>Add photos
        <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={e=>choose(e)}/>
      </label>}
      {entries.map(({key,file},i)=><div className="slideRow" key={key}>
        <div className="slideThumb"><SlidePhoto name={key} file={file}/></div>
        <div>
          <strong>{i===0?'Opening photo':'Photo '+(i+1)}</strong>
          <div className="slideActions">
            <label className="filePick">Replace<input aria-label={'Replace photo '+(i+1)} type="file"
              accept="image/jpeg,image/png,image/webp" onChange={e=>choose(e,i)}/></label>
            <button aria-label={'Move photo '+(i+1)+' up'} disabled={!i} onClick={()=>move(i,-1)}><ArrowUp size={18}/></button>
            <button aria-label={'Move photo '+(i+1)+' down'} disabled={i===entries.length-1} onClick={()=>move(i,1)}><ArrowDown size={18}/></button>
            <button aria-label={'Remove photo '+(i+1)} disabled={entries.length===1}
              onClick={()=>change(entries.filter(e=>e.key!==key))}><Trash2 size={17}/></button>
          </div>
        </div>
      </div>)}
      <div className="slideSave">
        <button className="button" disabled={!dirty} onClick={save}>{busy?'Working…':'Save slideshow'}</button>
        {dirty?<button onClick={()=>change(saved.slides.map(key=>({key})))}>Reset</button>:<a href="#">View homepage</a>}
      </div>
    </fieldset>:!error&&<p>Loading photos…</p>}
    {error&&<p role="alert">{error}</p>}
    <p role="status">{message}</p>
  </section>
}
