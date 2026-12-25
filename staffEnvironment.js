export const staffProject='https://lsenghkpzjboaxjemflu.supabase.co'
export const staffBranch='staff-permissions'

export function previewAllowed(environment,branch,url){
  return environment!=='preview'||(branch===staffBranch&&url===staffProject)
}

// Extra protection against accidental writes in the preview UI. RLS remains authoritative.
export function diagnosticRequest(method,path){
  if(method==='POST'&&/^\/auth\/v1\/factors\/[a-f0-9-]{36}\/(challenge|verify)$/i.test(path))return true
  return ['GET','HEAD'].includes(method)||method==='POST'&&[
    '/rest/v1/rpc/my_staff_sessions',
    '/auth/v1/token','/auth/v1/logout','/rest/v1/rpc/my_staff_role','/rest/v1/rpc/my_staff_access','/rest/v1/rpc/staff_can'
  ].includes(path)
}

export function staffStatus(account,error){
  if(!error&&account?.challenge===true)return 'challenge'
  if(!error&&account?.expired===true)return 'expired'
  return accessStatus(account?.role,error)
}

export function adminAccess(role,route,orderAdmin,permissions=[]){
  if(typeof role==='string'&&/^custom:[0-9a-f-]{36}$/.test(role)){
    return route==='admin'||(route==='admin/discounts'&&permissions.includes('discounts'))||
      Boolean(orderAdmin&&permissions.includes('orders')&&(route==='admin/orders'||route.startsWith('admin/orders/')))
  }
  if(!['owner','sales','developer'].includes(role))return false
  if(route==='admin')return true
  if(orderAdmin&&(route==='admin/orders'||route.startsWith('admin/orders/')))return role==='owner'||role==='sales'
  return role==='owner'&&['admin/staff','admin/settings','admin/content','admin/discounts','admin/display','admin/slideshow'].includes(route)
}

export function accessStatus(role,error){
  if(error)return ['PGRST202','42883'].includes(error.code)?'missing':'unavailable'
  return adminAccess(role,'admin',false)?'approved':'denied'
}
