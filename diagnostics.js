async function timed(job){
  let timer
  try{
    return await Promise.race([job(),new Promise((_,reject)=>{timer=setTimeout(reject,10000)})])
  }finally{clearTimeout(timer)}
}

export async function diagnostics(client,secure,serverConfig){
  const rows=[]
  const add=(name,status,detail)=>rows.push({name,status,detail})
  async function test(name,job,success,help){
    try{
      const result=await timed(job)
      if(result===null)add(name,'Skipped','No published product photo available.')
      else if(result)add(name,'Passed',success)
      else throw Error()
      return Boolean(result)
    }catch{add(name,'Review',help);return false}
  }
  if(!await test('Diagnostics access',async()=>{
    const {data,error}=await client.rpc('my_staff_role')
    return !error&&(data==='developer'||(data?.startsWith('custom:')&&(await client.rpc('staff_can',{capability:'diagnostics'})).data===true))
  },'Access to diagnostics confirmed.','Sign in again or ask the Owner to confirm access.'))return rows
  add('Browser security',secure?'Passed':'Review',secure?'Secure browser context.':'Open the HTTPS site.')
  await test('Authentication',async()=>{
    const {data,error}=await client.auth.getUser()
    return !error&&data.user?.id
  },'Supabase verified this session.','Sign out and reconnect.')
  await test('Business settings',async()=>{
    const {data,error}=await client.from('business_settings').select('id').eq('id',1).single()
    return !error&&data?.id===1
  },'Public settings are readable.','Check the settings migration and read policy.')
  let photo
  const catalogue=await test('Public catalogue',async()=>{
    const {data,error}=await client.from('products').select('photo_path').eq('published',true).limit(1)
    if(error||!Array.isArray(data))return false
    photo=data[0]?.photo_path
    return true
  },'Published product query succeeded.','Check product schema and read access.')
  if(catalogue)await test('Product storage',async()=>{
    if(!photo)return null
    if(!/^[0-9a-f-]{36}\.jpg$/i.test(photo))return false
    const {data,error}=await client.storage.from('product-photos').download(photo)
    return !error&&data?.size>0&&data.type.startsWith('image/')
  },'One published image downloaded.','Check the published image and storage policy.')
  else add('Product storage','Skipped','Catalogue unavailable.')
  if(serverConfig)await test('Resend configuration',serverConfig,'Email settings present. Delivery was not tested.','Check server email configuration.')
  else add('Resend','Skipped','Production settings are unavailable here. No email sent.')
  add('Paystack','Disabled','Payments have not been enabled.')
  return rows
}
