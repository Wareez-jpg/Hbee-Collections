import {useBusiness} from './BusinessSettings'
import {initialSlides,startCarousel} from './carousel'
import React,{useEffect,useRef,useState} from 'react'
import {ArrowRight,ChevronLeft,ChevronRight,Pause,Play} from 'lucide-react'

import {client,usePhoto} from './productStore'
import {originals,readShow,gallery} from './slideshow'

export function SlidePhoto({name,file,onFailure}){
  const {art,name:shop}=useBusiness()
  const original=originals[name]
  const photo=usePhoto(file||original?null:name,gallery)
  const [local,setLocal]=useState('')
  useEffect(()=>{
    if(!file)return
    const url=URL.createObjectURL(file)
    setLocal(url)
    return ()=>URL.revokeObjectURL(url)
  },[file])
  useEffect(()=>{
    if(photo?.error)onFailure?.(name)
  },[photo?.error,name,onFailure])
  if(original?.tile)return <div className="tile" role="img" aria-label={original.alt}
    style={{backgroundImage:art.samples?"url("+art.samples+")":undefined,backgroundPosition:original.tile}}/>
  const src=original?.cover?art.cover:local||photo?.src
  return src?<img className={original?.cover?"cover":undefined} onError={()=>onFailure?.(name)} src={src} alt={original?.alt||shop+' jewellery'}/>:
    <span className="slidePlaceholder">{photo?.error?'Photo unavailable':''}</span>
}

export default function Hero({hasProducts}){
  const {art}=useBusiness()
  const [slides,setSlides]=useState(client?[]:initialSlides)
  useEffect(()=>{
    if(!client)return
    let active=true
    async function refresh(){
      try{
        const show=await readShow()
        if(active)setSlides(show.slides)
      }catch{if(active)setSlides(current=>current.length?current:initialSlides)}
    }
    refresh()
    window.addEventListener('focus',refresh)
    return ()=>{active=false;window.removeEventListener('focus',refresh)}
  },[])
  const [failed,setFailed]=useState([])
  const visible=slides.filter(key=>!failed.includes(key)&&(!originals[key]||(key==="cover"?art.cover:art.samples)))
  const skip=React.useCallback(key=>setFailed(old=>old.includes(key)?old:[...old,key]),[])
  return <Carousel key={visible.join(',')} slides={visible} hasProducts={hasProducts} skip={skip}/>
}

function Carousel({slides,hasProducts,skip}){
  const {name,headline}=useBusiness()
  const words=headline?.trim().split(/\s+/)||[]
  const [index,setIndex]=useState(0)
  const [paused,setPaused]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const start=useRef(null)
  function step(direction){
    setIndex(i=>(i+direction+slides.length)%slides.length)
  }
  useEffect(()=>startCarousel(slides.length,paused,()=>step(1)),[paused,slides.length])
  function swipe(event){
    if(slides.length<2 || !start.current)return
    const end=event.changedTouches[0]
    const distance=end.clientX-start.current.clientX
    if(Math.abs(distance)>45 && Math.abs(distance)>Math.abs(end.clientY-start.current.clientY))step(distance<0?1:-1)
    start.current=null
  }
  return <section className="hero" aria-label={name} aria-roledescription="carousel"
    onTouchStart={e=>start.current=e.touches[0]} onTouchEnd={swipe}>
    {slides.map((slide,i)=><div key={slide} aria-hidden={index!==i}
      className={'scene '+(i===index?'current':'')+(originals[slide]?.tile?' sample':'')}>
      <SlidePhoto name={slide} onFailure={skip}/>
    </div>)}
    <div className="heroCopy">
      {headline&&<h1>{words.length>1&&<>{words.slice(0,-1).join(' ')}<br/></>}<i>{words.at(-1)}</i></h1>}
      <a className="button" href="#shop">{hasProducts?'Shop the collection':'Explore the collections'} <ArrowRight size={19}/></a>
    </div>
    {slides.length>1 && <div className="slideTools">
      <button aria-label="Previous photo" onClick={()=>step(-1)}><ChevronLeft/></button>

      <button aria-label="Next photo" onClick={()=>step(1)}><ChevronRight/></button>
      <button aria-label={paused?'Play slideshow':'Pause slideshow'} onClick={()=>setPaused(!paused)}>
        {paused?<Play size={16}/>:<Pause size={16}/>}
      </button>
    </div>}
  </section>
}
