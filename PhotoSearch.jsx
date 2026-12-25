import React,{useEffect,useRef,useState} from 'react'
import {Camera,Search,X} from 'lucide-react'
import {signature,side,distance,rankPieces} from './visualMatch'
import './photoSearch.css'

function describe(image){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=side
  const context=canvas.getContext('2d')
  context.fillStyle='white'
  context.fillRect(0,0,side,side)
  const w=image.naturalWidth,h=image.naturalHeight,size=Math.min(w,h)
  context.drawImage(image,(w-size)/2,(h-size)/2,size,size,0,0,side,side)
  return signature(context.getImageData(0,0,side,side).data)
}

export default function PhotoSearch({pieces,cards,query,search,focus,children}){
  const [file,choose]=useState(null)
  const [photo,setPhoto]=useState(null)
  const [error,fail]=useState('')
  const [scores,update]=useState(new Map())
  const [waiting,setWaiting]=useState(false)
  const grid=useRef(null)
  const picker=useRef(null)
  useEffect(()=>{
    if(!file)return
    const url=URL.createObjectURL(file)
    const image=new Image()
    let active=true
    image.src=url
    image.decode().then(()=>{
      if(active)setPhoto({url,features:describe(image)})
    }).catch(()=>{
      if(active){fail('Could not read that photo. Try a JPEG, PNG or WebP image.');choose(null)}
    })
    return ()=>{active=false;URL.revokeObjectURL(url)}
  },[file])

  // Read already displayed cover images. No file upload, external model or
  // extra Storage download. Score in short batches so mobile scrolling stays responsive.
  useEffect(()=>{
    if(!photo)return
    setWaiting(true)
    const timeout=setTimeout(()=>setWaiting(false),8000)
    let frame
    const node=grid.current
    const found=new Map(),queue=[]
    function process(){
      frame=null
      for(let n=0;n<6&&queue.length;n++){
        const img=queue.shift()
        if(!img.isConnected||!img.naturalWidth)continue
        try{found.set(img.dataset.cover,distance(photo.features,describe(img)))}
        catch{/* Unreadable covers remain at the end of the list. */}
      }
      update(new Map(found))
      if(queue.length)frame=requestAnimationFrame(process)
    }
    function enqueue(img){
      if(!img.dataset.cover||!img.complete||found.has(img.dataset.cover))return
      queue.push(img)
      if(!frame)frame=requestAnimationFrame(process)
    }
    const loaded=event=>enqueue(event.target)
    node.addEventListener('load',loaded,true)
    node.querySelectorAll('img[data-cover]').forEach(enqueue)
    return ()=>{clearTimeout(timeout);node.removeEventListener('load',loaded,true);cancelAnimationFrame(frame)}
  },[photo,pieces])
  function reset(next=null){
    setPhoto(null);update(new Map());fail('');choose(null)
    if(!next)return
    if(!/^image\/(jpeg|png|webp)$/i.test(next.type)||next.size>12*1024*1024){
      fail('Choose a JPEG, PNG or WebP photo up to 12 MB.');return
    }
    choose(next)
  }
  const matches=pieces.filter(p=>scores.has(p.photo_path)).length
  return <>
    <div className="searchTools">
      <label className="search"><Search size={19}/><input type="search" placeholder="Search jewellery" aria-label="Search jewellery" autoFocus={focus} value={query} onChange={e=>search(e.target.value)}/></label>
      <input hidden ref={picker} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose jewellery photo"
        onChange={e=>{const input=e.target;if(input.files[0])reset(input.files[0]);input.value=''}}/>
      <button className="photoPicker" onClick={()=>picker.current.click()}><Camera size={19}/>{file?'Change photo':'Search by photo'}</button>
    </div>
    {error&&<p role="alert">{error}</p>}
    {!file&&<small className="photoHint">Choose a close-up with the piece in the centre. Your photo stays on this device.</small>}
    {file&&<div className="photoQuery">
      {photo&&<img src={photo.url} alt="Your reference"/>}
      <div><strong>Visual suggestions</strong>
        <small role="status">{!photo?'Reading your photo…':!pieces.length?'No pieces in this selection.':matches?
          'Closest first · '+matches+' compared by colour, shape and texture.':waiting?'Waiting for cover photos…':'No usable covers. Try another category or refresh the shop.'}</small>
        <small>Private to this device. Results are approximate.</small>
      </div>
      <button className="icon" aria-label="Clear photo" onClick={()=>reset()}><X size={19}/></button>
    </div>}
    {children}
    <div ref={grid}>
      {pieces.length?<><div className="pieceCount">{pieces.length} {pieces.length===1?'piece':'pieces'}</div>
        {cards(photo?rankPieces(pieces,scores):pieces)}</>:<>
        <p>{query?'No pieces match your search.':'No pieces are available here right now.'}</p>
        <a className="inline" href="#shop" onClick={()=>search('')}>Explore all collections →</a></>}
    </div>
  </>
}
