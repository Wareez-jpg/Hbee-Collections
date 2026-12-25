import React,{useEffect,useState} from 'react'
import {ArrowDown,ArrowUp,Plus} from 'lucide-react'
import {client,checked,staffSandbox} from './productStore'
import {PageBody,pageNames} from './StorePages'

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
function status(page){
  return !page.published?'Draft':same(page.published,page.draft)?'Published':'Unpublished changes'
}

export default function ContentManager(){
  const [pages,setPages]=useState(null)
  const [slug,select]=useState('about')
  const [doc,edit]=useState(null)
  const [busy,wait]=useState(false)
  const [message,notify]=useState('')
  const [preview,show]=useState(false)
  const page=pages?.[slug]
  const dirty=page&&!same(doc,page.draft)
  const faq=slug==='faq'
  useEffect(()=>{
    if(!dirty)return
    function warn(event){event.preventDefault();event.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[dirty])
  async function load(){
    wait(true);notify('')
    try{
      const rows=checked(await client.from('content_pages').select('*'))
      const index=Object.fromEntries(rows.map(row=>[row.slug,row]))
      if(!Object.keys(pageNames).every(key=>index[key]))throw Error()
      setPages(index);edit(index[slug].draft)
    }catch{notify('Could not load pages. Check Owner access, the connection and the content migration.')}
    finally{wait(false)}
  }
  useEffect(()=>{load()},[])
  function leave(){return !dirty||window.confirm('Discard your unsaved edits?')}
  function change(fields){edit({...doc,...fields});notify('')}
  function section(i,patch){
    change({sections:doc.sections.map((part,index)=>index===i?{...part,...patch}:part)})
  }
  function move(i,delta){
    const sections=[...doc.sections]
    sections.splice(i+delta,0,...sections.splice(i,1))
    change({sections})
  }
  async function save(operation){
    if(busy||staffSandbox)return
    if(operation!=='hide'&&(!doc.title.trim()||(!doc.intro.trim()&&!doc.sections.length&&slug!=='contact')||
      doc.sections.some(s=>!s.heading.trim()||!s.text.trim()))){
      notify('Enter a title and page content. Fill in each section or remove it.')
      show(false);return
    }
    if(operation==='publish'&&!window.confirm('Publish these edits for everyone who visits the shop?'))return
    if(operation==='hide'&&!window.confirm('Remove this page from the shop? Your saved draft will stay here.'))return
    wait(true);notify('')
    try{
      const updated=checked(await client.rpc('edit_content',{page_slug:slug,expected:page.revision,operation,document:doc}))
      setPages({...pages,[slug]:updated});edit(updated.draft)
      notify({draft:'Draft saved. The shop is unchanged.',publish:'Page published.',hide:'Page unpublished. Draft retained.'}[operation])
    }catch(error){notify(error.code==='40001'?'Another session changed this page. Copy your edits before reloading.':'Unable to save. Check your connection and Owner access.')}
    finally{wait(false)}
  }
  return <div className="contentManager">
    <a href="#admin" onClick={e=>{if(busy||!leave())e.preventDefault()}}>← Dashboard</a>
    <h2>Content Management</h2>
    {staffSandbox?<p>Editing is disabled in diagnostics. Use the dashboard to manage pages.</p>:null}
    {!doc&&busy&&<p>Loading pages…</p>}
    {page&&<fieldset disabled={busy}>
      <label>Customer page
        <select value={slug} onChange={e=>{
          if(!leave())return
          const key=e.target.value
          select(key);edit(pages[key].draft);notify('');show(false)
        }}>
          {Object.entries(pageNames).map(([key,name])=><option key={key} value={key}>{name} · {status(pages[key])}</option>)}
        </select>
      </label>
      <div className="row"><small>{dirty?'Unsaved edits':status(page)}</small>
        {page.published&&<a className="remove" href={'#info/'+slug} target="_blank" rel="noreferrer">View published page ↗</a>}
      </div>
      <p>Published pages appear in the shop footer. Only you can see drafts.</p>
      {slug==='contact'&&<p>Contact links, location and hours come from Business settings.</p>}
      <button className="button secondary" aria-pressed={preview} onClick={()=>show(!preview)}>{preview?'Return to editing':'Preview page'}</button>
      {preview?<PageBody key={slug} slug={slug} doc={doc}/>:<>
        <label>Page title<input maxLength={80} value={doc.title} onChange={e=>change({title:e.target.value})}/></label>
        <label>Introduction<textarea rows={3} maxLength={1000} value={doc.intro} onChange={e=>change({intro:e.target.value})}/></label>
        {doc.sections.map((part,i)=><div className="pagePart" key={i}>
          <label>{faq?'Question':'Heading'} {i+1}<input maxLength={120} value={part.heading} onChange={e=>section(i,{heading:e.target.value})}/></label>
          <label>{faq?'Answer':'Text'}<textarea rows={4} maxLength={1000} value={part.text} onChange={e=>section(i,{text:e.target.value})}/></label>
          <div className="pageButtons">
            <button aria-label={'Move section '+(i+1)+' up'} disabled={!i} onClick={()=>move(i,-1)}><ArrowUp size={17}/></button>
            <button aria-label={'Move section '+(i+1)+' down'} disabled={i===doc.sections.length-1} onClick={()=>move(i,1)}><ArrowDown size={17}/></button>
            <button className="danger" onClick={()=>{if(window.confirm('Remove this section from your edits?'))change({sections:doc.sections.filter((_,j)=>i!==j)})}}>Remove</button>
          </div>
        </div>)}
        {doc.sections.length<12&&<button className="inline" onClick={()=>change({sections:[...doc.sections,{heading:'',text:''}]})}><Plus size={17}/> Add {faq?'question':'section'}</button>}
      </>}
      {!staffSandbox&&<div className="pageButtons">
        <button className="button secondary" disabled={!dirty} onClick={()=>save('draft')}>Save draft</button>
        <button className="button" disabled={!dirty&&status(page)==='Published'} onClick={()=>save('publish')}>Publish</button>
        {page.published&&<button className="danger" disabled={dirty} onClick={()=>save('hide')}>Unpublish</button>}
      </div>}
    </fieldset>}
    <p role="status">{message}</p>
    {message&&<button className="remove" disabled={busy} onClick={()=>{if(leave())load()}}>Reload pages</button>}
  </div>
}
