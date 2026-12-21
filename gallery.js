export const maxPhotos=20
export const productPaths=p=>[p.photo_path,...(p.angle_paths||[])].filter(Boolean)

// Keep prior files until the revision-checked row save succeeds. Storage policies
// also protect any path that is still referenced after an ambiguous network error.
export async function saveGallery(original,gallery,bucket,write){
  if(gallery.length>maxPhotos)throw Error('Too many photos')
  const paths=[],uploaded=[]
  try{
    for(const photo of gallery){
      if(photo.path){paths.push(photo.path);continue}
      const path=crypto.randomUUID()+'.jpg'
      const {error}=await bucket.upload(path,photo.blob,{contentType:'image/jpeg',upsert:false})
      if(error)throw error
      uploaded.push(path)
      paths.push(path)
    }
    await write({photo_path:paths[0]||null,angle_paths:paths.slice(1)})
  }catch(error){
    if(uploaded.length)await bucket.remove(uploaded).catch(()=>{})
    throw error
  }
  const unused=productPaths(original).filter(path=>!paths.includes(path))
  if(!unused.length)return true
  try{
    const {data,error}=await bucket.remove(unused)
    return !error&&data?.length===unused.length
  }catch{return false}
}
