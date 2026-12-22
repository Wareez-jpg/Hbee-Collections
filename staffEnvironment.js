export const staffProject='https://lsenghkpzjboaxjemflu.supabase.co'
export const staffBranch='codex/staff-permissions'

export function previewAllowed(environment,branch,url){
  return environment!=='preview'||(branch===staffBranch&&url===staffProject)
}

// Extra protection against accidental writes in the preview UI. RLS remains authoritative.
export function diagnosticRequest(method,path){
  return ['GET','HEAD'].includes(method)||method==='POST'&&[
    '/auth/v1/token','/auth/v1/logout','/rest/v1/rpc/my_staff_role'
  ].includes(path)
}

export function adminAccess(role,route,orderAdmin){
  if(!['owner','sales','developer'].includes(role))return false
  if(route==='admin')return true
  if(orderAdmin&&(route==='admin/orders'||route.startsWith('admin/orders/')))return role==='owner'||role==='sales'
  return role==='owner'&&['admin/staff','admin/settings','admin/discounts','admin/display','admin/slideshow'].includes(route)
}

export function accessStatus(role,error){
  if(error)return ['PGRST202','42883'].includes(error.code)?'missing':'unavailable'
  return ['owner','sales','developer'].includes(role)?'approved':'denied'
}
