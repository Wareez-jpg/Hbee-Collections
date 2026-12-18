import {client,checked} from './productStore'
import {productRow} from './bulk'

// A single insert commits the whole batch. Never upsert a matching code.
export async function saveBatch(drafts,publish,progress){
  const rows=drafts.map(d=>productRow(d,publish))
  const bucket=client.storage.from('product-photos')
  const uploaded=[]
  try{
    const photos=drafts.flatMap(d=>d.photos)
    for(const photo of photos){
      progress('Uploading '+(uploaded.length+1)+' of '+photos.length)
      checked(await bucket.upload(photo.path,photo.file,{contentType:'image/jpeg',upsert:false}))
      uploaded.push(photo.path)
    }
    progress('Saving products…')
    checked(await client.from('products').insert(rows))
  }catch(error){
    // Storage policies protect any files already linked after a lost response.
    if(uploaded.length)await bucket.remove(uploaded).catch(()=>{})
    throw error
  }
}
