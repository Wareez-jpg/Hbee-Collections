// Display only. Admin access is checked separately against product_admins.
export function cleanName(value){
  if(typeof value!=='string')return ''
  const name=value.trim().replace(/\s+/gu,' ')
  return name.length<=40 && !/[@\p{Cc}\p{Cf}]/u.test(name) ? name : ''
}

export function greetingName(user){
  const data=user?.user_metadata
  return [data?.hbee_name,data?.first_name,data?.display_name,data?.full_name,data?.name]
    .map(cleanName).find(Boolean) || ''
}
