// Preview must never inherit the live project's credentials.
export const testProject='https://zxvdbypdnuhnatrhfivh.supabase.co'
export const testBranch='codex/staff-permissions'

export function previewAllowed(environment,branch,url){
  return environment!=='preview'||(branch===testBranch&&url===testProject)
}

export function accessStatus(role,error){
  if(error)return ['PGRST202','42883'].includes(error.code)?'missing':'unavailable'
  return ['owner','sales','developer'].includes(role)?'approved':'denied'
}
