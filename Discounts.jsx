import React,{useState,useEffect} from 'react'
import {client,checked} from './productStore'
import {money} from './Orders'

export default function Discounts(){
  const [rows,setRows]=useState([])
  const [message,show]=useState('')
  const [busy,wait]=useState(true)
  const [editing,edit]=useState(null)
  useEffect(()=>{
    client.from('discount_codes').select('*').order('code').then(checked)
      .then(setRows).catch(()=>show('Unable to load codes. Check your connection and database setup.'))
      .finally(()=>wait(false))
  },[])
  async function save(e){
    e.preventDefault()
    const form=e.currentTarget
    const values=Object.fromEntries(new FormData(form))
    const code=values.code.trim().toUpperCase()
    if(!/^[A-Z0-9_-]{3,24}$/.test(code))return show('Use 3–24 letters, digits, hyphens or underscores.')
    wait(true)
    try{
      const fields={percent:Number(values.percent),minimum:Number(values.minimum),ends:values.ends||null,
        active:values.active==='yes',revision:crypto.randomUUID()}
      const table=client.from('discount_codes')
      const query=editing?table.update(fields).eq('code',code).eq('revision',editing.revision):table.insert({...fields,code})
      const saved=checked(await query.select('*').single())
      setRows([saved,...rows.filter(r=>r.code!==code)])
      form.reset()
      edit(null)
      show(code+' saved.')
    }catch(err){show(err.code==='23505'?'That code already exists. Edit it below.':'Save failed. Refresh to check for changes.')}
    finally{wait(false)}
  }
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Lagos'}).format(new Date())
  return <section>
    <a className="inline" href="#admin">← Dashboard</a>
    <h2>Discount codes</h2>
    <p>One percentage discount per order. Applies to jewellery only, before delivery fees.</p>
    <form key={editing?.code||'new'} onSubmit={save}>
      <fieldset disabled={busy}>
        <label>Code<input name="code" required readOnly={!!editing} maxLength={24} defaultValue={editing?.code} placeholder="WELCOME10"/></label>
        <div className="pair">
          <label>Percent off<input type="number" min="1" max="99" required name="percent" defaultValue={editing?.percent}/></label>
          <label>Minimum (₦)<input type="number" min="0" max="999999999999.99" step="0.01" required name="minimum" defaultValue={editing?.minimum??0}/></label>
        </div>
        <label>Last valid day in Nigeria (optional)<input type="date" name="ends" defaultValue={editing?.ends||''}/></label>
        <label>Status<select name="active" defaultValue={editing?.active===false?'no':'yes'}>
          <option value="yes">Enabled</option><option value="no">Paused</option>
        </select></label>
        <button className="button">{editing?'Save changes':'Create code'}</button>
        {editing&&<button type="button" className="inline" onClick={()=>edit(null)}>Cancel</button>}
      </fieldset>
    </form>
    <p role="status">{busy?'Working…':message}</p>
    {rows.map(r=><button className="galleryLink" key={r.code} disabled={busy}
      onClick={()=>{edit(r);show('');window.scrollTo(0,0)}}>
      <span>{r.code} · {r.percent}% off
        <small>{!r.active?'Paused':r.ends&&r.ends<today?'Expired':'Enabled'} · From {money(r.minimum)}{r.ends?' · Through '+r.ends:''}</small>
      </span>Edit
    </button>)}
  </section>
}
