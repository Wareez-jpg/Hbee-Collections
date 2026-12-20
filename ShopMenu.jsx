import React,{useState,useEffect,useRef} from 'react'
import {ChevronDown} from 'lucide-react'
import {collections,shopLink} from './collections'

export default function ShopMenu({open,close}){
  const [expanded,setExpanded]=useState('')
  const nav=useRef(null)
  useEffect(()=>{
    function dismiss(event){
      if(event.type==='keydown' && event.key!=='Escape')return
      if(event.type==='pointerdown' && event.target.closest('header'))return
      if(event.type==='keydown' && expanded)
        nav.current.querySelector('[aria-expanded=true]')?.focus()
      setExpanded('')
      close()
    }
    document.addEventListener('pointerdown',dismiss)
    document.addEventListener('keydown',dismiss)
    return ()=>{
      document.removeEventListener('pointerdown',dismiss)
      document.removeEventListener('keydown',dismiss)
    }
  },[expanded,close])
  useEffect(()=>{if(!open)setExpanded('')},[open])
  function choose(){setExpanded('');close()}
  return <nav ref={nav} aria-label="Collections" className={open?'open':''}
    onBlur={e=>{if(e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))choose()}}>
    <a href="#shop" onClick={choose}>Shop All</a>
    {collections.map(group=><div key={group.id} className="menuGroup">
      <button aria-expanded={expanded===group.id} onClick={()=>setExpanded(expanded===group.id?'':group.id)}>
        {group.title}<ChevronDown size={16}/>
      </button>
      {expanded===group.id && <div className="menuItems">
        <a href={'#shop/'+group.id} onClick={choose}>View all {group.title}</a>
        {group.categories.map(c=><a key={c} href={shopLink(c,group)} onClick={choose}>{c}</a>)}
      </div>}
    </div>)}
  </nav>
}
