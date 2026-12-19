// Keep practice records available to the owner without presenting them as stock.
export function isPlaceholder(text){
  return /(?:^|[^\p{L}])(?:test|testing|demo|dummy|sample|placeholder|lorem ipsum|example|preview)(?=$|[^\p{L}])/iu.test(text||'')
}

export function shopPieces(rows,practice=false){
  return rows.filter(p=>p.published && !p.demo && !p.archived && p.stock>0 &&
    p.name?.trim() && p.photo_path && (practice?p.name==='Test necklace':!isPlaceholder(p.name)))
    .map(p=>isPlaceholder(p.description)?{...p,description:''}:p)
}

export const deliveryChoices=(rows,practice=false)=>rows.filter(z=>z.active && z.name?.trim() && (practice?z.name==='Test area':!isPlaceholder(z.name)))

// A bag is a browser-local selection. Only the isolated order server can accept a checkout.
export function canAddToBag(p){
  return Boolean(p?.published && !p.demo && !p.archived && p.stock>0 &&
    Number.isFinite(p.price) && p.price>0)
}
