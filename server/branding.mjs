export function branding(row){
  return {name:row?.name?.replace(/[\r\n]+/g,' ').trim()||'Shop',caption:row?.caption||''}
}
export async function readBrand(url,apikey,request=fetch){
  try{
    const response=await request(new URL('/rest/v1/business_settings?id=eq.1&select=name,caption',url),
      {headers:{apikey},redirect:'error',signal:AbortSignal.timeout(2500)})
    if(response.ok)return branding((await response.json())[0])
  }catch{/* A settings outage must not prevent an order notification. */}
  return branding()
}
export async function localBrand(db){
  return branding((await db.query('select name,caption from business_settings where id=1')).rows[0])
}
