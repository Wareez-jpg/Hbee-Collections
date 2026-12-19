import {visibleSlides} from './carousel'
import {client,checked} from './productStore'

export const originals={
  cover:{src:'/hero.png',alt:'Hbee jewellery'},
  coin:{tile:'right top',alt:'Coin pendant and chain'},
  wave:{tile:'left bottom',alt:'Wave rings'},
  links:{tile:'right bottom',alt:'Oval link bracelet'},
  hoops:{tile:'left top',alt:'Sculpted hoops'}
}
export const gallery=client?.storage.from('hero-photos')

export async function readShow(){
  const row=checked(await client.from('homepage').select('*').eq('id',1).single())
  return {...row,slides:visibleSlides(row.slides,import.meta.env.DEV)}
}

export async function saveShow(previous,entries){
  const uploaded=[]
  const slides=entries.map(entry=>entry.key)
  let saved
  try{
    for(const {key,file} of entries){
      if(!file)continue
      checked(await gallery.upload(key,file,{contentType:'image/jpeg',upsert:false}))
      uploaded.push(key)
    }
    // Compare revisions so two open editors cannot silently overwrite each other.
    saved=checked(await client.from('homepage')
      .update({slides,revision:crypto.randomUUID()})
      .eq('id',1).eq('revision',previous.revision).select('*').single())
  }catch(error){
    if(uploaded.length)await gallery.remove(uploaded).catch(()=>{})
    throw error
  }
  const unused=previous.slides.filter(key=>!originals[key]&&!slides.includes(key))
  if(unused.length){
    try{checked(await gallery.remove(unused))}
    catch{return {saved,warning:'Old files could not be cleared from storage.'}}
  }
  return {saved}
}
