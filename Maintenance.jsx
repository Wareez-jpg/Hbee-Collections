import React,{useState,useEffect,useRef} from 'react'
import {client,staffSandbox} from './productStore'
import {diagnostics} from './diagnostics'

async function emailConfig(){
  const {data:{session}}=await client.auth.getSession()
  const res=await fetch('/api/staff',{method:'POST',headers:{
    Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'
  },body:JSON.stringify({action:'health'})})
  return res.ok&&(await res.json()).emailConfigured===true
}

export function Maintenance(){
  const [rows,setRows]=useState([])
  const [busy,setBusy]=useState(false)
  const [time,setTime]=useState('')
  const running=useRef(false)
  async function run(){
    if(running.current)return
    running.current=true
    setBusy(true)
    setRows([])
    try{
      setRows(await diagnostics(client,window.isSecureContext,import.meta.env.PROD&&!staffSandbox?emailConfig:null))
      setTime(new Date().toLocaleTimeString())
    }finally{running.current=false;setBusy(false)}
  }
  useEffect(()=>{run()},[])
  const issues=rows.filter(r=>r.status==='Review').length
  return <section className="health">
    <h2>Developer Tools &amp; System Health</h2>
    <button className="button" disabled={busy} onClick={run}>{busy?'Checking…':'Run Full Diagnostics'}</button>
    <p role="status">{busy?'Running diagnostics…':time+' · '+rows.filter(r=>r.status==='Passed').length+' passed · '+issues+' to review'}</p>
    {rows.map(({name,status,detail})=><div className="healthItem" key={name}>
      <strong>{name}</strong><span data-state={status}>{status}</span>
      <small>{detail}</small>
    </div>)}
  </section>
}
