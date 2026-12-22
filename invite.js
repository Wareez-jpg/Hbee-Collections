// Supabase can fall back to the Site URL without the staff query parameter.
// Capture the callback before the storefront interprets the hash as a route.
export function staffCallback(search,hash){
  const query=new URLSearchParams(search)
  const fragment=new URLSearchParams(hash.slice(1))
  const explicit=query.get('staff')==='invite'
  const source=fragment.has('type')||fragment.has('token_hash')||fragment.has('access_token')?fragment:query
  const expired=[query,fragment].some(p=>p.get('error_code')==='otp_expired')
  const recovery=source===fragment&&source.get('type')==='recovery'&&!source.has('token_hash')
  if(!explicit&&source.get('type')!=='invite'&&!expired&&!recovery)return undefined
  if([query,fragment].some(p=>p.has('error')||p.has('error_code')))return null
  // Replacement links still require pending_staff_invite() before a password change.
  if(recovery){
    const access_token=source.get('access_token'),refresh_token=source.get('refresh_token')
    return access_token&&refresh_token?{access_token,refresh_token}:null
  }
  if(source.has('type')&&source.get('type')!=='invite')return null
  if(source===query&&!query.has('token_hash'))return null
  return inviteFromFragment('#'+source.toString())
}

// Supabase's default email returns a session. A custom template can instead
// return a single-use token hash, exchanged on explicit form submission.
export function inviteFromFragment(fragment){
  const params=new URLSearchParams(fragment.slice(1))
  if(params.has('error')||params.has('error_code'))return null
  const token_hash=params.get('token_hash')
  if(token_hash)return {token_hash,type:'invite'}
  const access_token=params.get('access_token')
  const refresh_token=params.get('refresh_token')
  if(params.get('type')!=='invite'||!access_token||!refresh_token)return null
  return {access_token,refresh_token}
}
