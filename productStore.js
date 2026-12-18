import {practising} from './practice'
import {shopPieces} from './storefront'
import {createClient} from '@supabase/supabase-js'
import {useEffect,useState} from 'react'

const url=import.meta.env.VITE_SUPABASE_URL
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const configured=Boolean(url || key)
const valid=/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) || /^http:\/\/127\.0\.0\.1:\d+$/.test(url)
export const client=valid && key?.startsWith('sb_publishable_') ?
  createClient(url,key,{auth:{detectSessionInUrl:false,storage:window.sessionStorage,
    ...(import.meta.env.DEV && import.meta.env.VITE_LOCAL_SESSION ? {storageKey:import.meta.env.VITE_LOCAL_SESSION} : {})}}) : null

export function checked({data,error}){
  if(error) throw error
  return data
}
const photos=client?.storage.from('product-photos')
export async function catalogueRows(admin=false){
  let query=client.from('products').select('*').order('created_at',{ascending:false})
  if(!admin) query=query.eq('published',true)
  const rows=checked(await query)
  if(!admin)return shopPieces(rows,practising)
  return rows.filter(row=>row.demo===false && !/^demo(?:\s|$)/i.test(row.name))
}

export function useCatalogue(fallback,route){
  const [state,set]=useState({products:configured?[]:fallback,loading:configured})
  useEffect(()=>{
    if(!configured) return
    if(route.startsWith('track/')||route==='admin'||route.startsWith('admin/')){set({products:[],loading:true});return}
    let active=true
    function refresh(){
      if(!client){set({products:[],error:true});return}
      catalogueRows().then(products=>{if(active)set({products})})
        .catch(()=>{if(active)set({products:[],error:true})})
    }
    refresh()
    window.addEventListener('focus',refresh)
    return ()=>{active=false;window.removeEventListener('focus',refresh)}
  },[route])
  return state
}

// Fetch through Storage policies. Blob URLs stay local to the current page.
export function usePhoto(path,bucket=photos){
  const [image,set]=useState(null)
  useEffect(()=>{
    if(!path) return
    let active=true, src
    bucket.download(path).then(checked).then(blob=>{
      if(active){src=URL.createObjectURL(blob);set({path,src})}
    }).catch(()=>{if(active)set({path,error:true})})
    return ()=>{active=false;if(src)URL.revokeObjectURL(src)}
  },[path,bucket])
  return image?.path===path ? image : null
}

export async function deleteArchived(item){
  const deleted=checked(await client.from('products').delete()
    .eq('id',item.id).eq('archived',true).select('photo_path').single())
  const paths=[deleted.photo_path,...(item.angle_paths||[])].filter(Boolean)
  if(!paths.length)return true
  try{
    const removed=checked(await photos.remove(paths))
    return removed.length===paths.length
  }catch{return false}
}

export async function saveProduct(original,fields,photo){
  let path=original.photo_path
  if(photo){
    path=crypto.randomUUID()+'.jpg'
    checked(await photos.upload(path,photo,{contentType:'image/jpeg',upsert:false}))
  }
  const values={...fields,photo_path:path}
  // Existing installations can keep saving drafts until the inventory migration runs.
  if(!values.collection && original.collection===undefined)delete values.collection
  if(original.archived===undefined)delete values.archived
  const table=client.from('products')
  let request=original.id?table.update(values).eq('id',original.id):table.insert(values)
  if(original.id && original.archived!==undefined)request=request.eq('archived',original.archived)
  if(original.id){
    request=request.eq('stock',original.stock)
    if(original.revision!=null)request=request.eq('revision',original.revision)
  }
  const result=await request.select("id").single()
  if(result.error && photo) await photos.remove([path])
  checked(result)
  if(photo && original.photo_path) await photos.remove([original.photo_path])
}

// Resize and re-encode to remove phone location metadata.
export async function preparePhoto(file){
  if(file.size>20000000 || !['image/jpeg','image/png','image/webp','image/heic','image/heif'].includes(file.type))
    throw Error('Select a JPEG, PNG or WebP up to 20 MB.')
  const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'})
  const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(bitmap.width*scale))
  canvas.height=Math.max(1,Math.round(bitmap.height*scale))
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
  bitmap.close()
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.88))
  if(!blob || blob.size>5242880)throw Error('Please try a smaller photo.')
  return blob
}
