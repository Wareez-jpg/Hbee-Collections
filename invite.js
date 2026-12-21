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
