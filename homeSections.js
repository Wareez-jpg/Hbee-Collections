export function homeSections(products,display){
  const lookup=new Map(products.map(p=>[p.id,p]))
  const featured=display.featured.map(id=>lookup.get(id)).filter(Boolean)
  const date=p=>Date.parse(p.first_published_at||p.created_at)
  const latest=products.filter(p=>!featured.includes(p)&&Number.isFinite(date(p)))
    .sort((a,b)=>date(b)-date(a)).slice(0,display.arrivals)
  return {featured,latest}
}
