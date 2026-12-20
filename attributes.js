export const tagGroups=[
  ['Style',['simple','bold','elegant','statement']],
  ['Occasion',['everyday','occasion','wedding','birthday','party']],
  ['Suitable for',['men','women','unisex']],
  ['Gift suitability',['gift']]
]
export const purities={'18k':['18k'],'21k-22k':['21k','22k'],'24k':['24k']}
export function matchesTags(p,filter){
  const tags=new Set(p.finder_tags||[])
  if(filter.purity && p.purity!==filter.purity)return false
  if(filter.audience && !tags.has(filter.audience) && !tags.has('unisex'))return false
  if(filter.style && !tags.has(filter.style) && !p.styles?.includes(filter.style))return false
  if(filter.event && !tags.has(filter.event) && !p.for?.includes(filter.purpose))return false
  if(!filter.purpose || tags.has(filter.purpose) || p.for?.includes(filter.purpose))return true
  if(filter.purpose==='occasion')return ['wedding','party','birthday'].some(t=>tags.has(t))
  return false
}
export function matchReason(p,state){
  const details=[state.silver?'Silver':state.purity,state.style,state.event||({occasion:'special occasions',everyday:'everyday wear',gift:'gifting'})[state.purpose],state.audience]
  if(state.limit)details.push('within budget')
  return details.filter(Boolean).join(' · ') || p.category
}
