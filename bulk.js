import {groupFor,unassigned} from './collections.js'
import {isPlaceholder} from './storefront.js'

export const byWeight=category=>['Earrings','Rings','Chic Rings','Men’s Rings','Pendants'].includes(category)
export const categoriesFor=group=>groupFor(group)?.categories||unassigned
export const groupOf=k=>k==='21k'||k==='22k'?'21k-22k':k
const labels=[
  [/\bear[\s-]?rings?\b|\bstuds?\b/i,'Earrings','Earrings'],
  [/\brings?\b/i,'Rings','Ring'],
  [/\bpendants?\b/i,'Pendants','Pendant'],
  [/\bnecklaces?\b/i,'Necklaces','Necklace'],
  [/\bbracelets?\b/i,'Bracelets','Bracelet']
]
const single=values=>new Set(values).size===1?values[0]:''
export function suggest(raw){
  const text=raw.replace(/(\d),(\d)/g,'$1.$2').replace(/\s+/g,' ')
  const label=text.replace(/(?:₦|[$£€]|\b(?:ngn|price|stock|qty|quantity))[\s:=]*[\d.,]+\s*k?\b/gi,' ')
    .replace(/\b[\d.,]+\s*k?\s*(?:ngn|naira)\b/gi,' ')
  const matches=labels.filter(([re])=>re.test(text))
  let [,category='',name='']=matches.length===1?matches[0]:[]
  const warnings=[]
  if(!category)warnings.push('Check the name and category.')
  if(category==='Earrings'){
    if(/\bstuds?\b/i.test(text))name='Stud Earrings'
    else if(/\bhoops?\b/i.test(text))name='Hoop Earrings'
  }
  const karats=[...label.matchAll(/\b(\d{1,2})\s*(?:karats?|carats?|kt|k)\b/gi)].map(m=>m[1]+'k')
  let purity=single(karats)
  if(!['18k','21k','22k'].includes(purity)||/(\d+)\s*[/–-]\s*\d+\s*(k|c)/i.test(text))purity=''
  if(karats.length&&!purity)warnings.push('Check the printed purity and collection.')
  const collection=groupOf(purity)
  if(collection==='18k'&&category==='Bracelets')category='Bracelets/Handchains'
  const weights=[...label.matchAll(/\b(\d+(?:\.\d+)?)\s*(?:g|gm|gms|grams?|grammes?)\b/gi)]
  const lengths=[...label.matchAll(/\b(\d+(?:\.\d+)?)\s*(cm\b|mm\b|in(?:ch(?:es)?)?\b|["″])/gi)]
  const range=/(^|\s)\.\d/.test(label)||/\d\s*(?:[–—/+-]|to|or)\s*\d/i.test(label)
  const weight_g=!range&&byWeight(category)&&weights.length===1?weights[0][1]:''
  const length=!range&&category==='Necklaces'&&lengths.length===1?lengths[0]:null
  // A price such as “₦50,000 each” does not establish the weight basis.
  const weightContext=weight_g?text.split(weights[0][0])[1]?.trim()||'':''
  const pair=/^(?:[(:,-] *|is )?(each pair|per pair|for (?:the )?pair|both earrings)\b/i.test(weightContext)
  const each=!pair&&/^(?:[(:,-] *|is )?(each|per earring|per piece|single earring)\b/i.test(weightContext)
  const conflicting=/\b(?:or|vs)\b/i.test(weightContext)||(/\bpair\b/i.test(weightContext)&&/\b(?:per earring|per piece|single earring)\b/i.test(weightContext))
  const weight_basis=category==='Earrings'&&weight_g&&!conflicting&&pair!==each?(pair?'pair':'each'):''
  if(byWeight(category)&&!weight_g)warnings.push('Check the weight. Only enter a confirmed value in grams.')
  if(category==='Necklaces'&&!length)warnings.push('Verify the necklace length and unit.')
  const unit=length?.[2].toLowerCase()
  return {name,category,collection,purity,weight_g,weight_basis,
    length_value:length?.[1]||'',length_unit:length?(['cm','mm'].includes(unit)?unit:'in'):'',warnings}
}
export function draft(photo){
  return {...suggest(photo.text),photos:[photo],price:'',stock:'',selected:false,
    product_code:'HB-'+crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase()}
}
export function groupDrafts(rows,source,target){
  const moving=rows.find(r=>r.product_code===source)
  if(!moving||source===target||!rows.some(r=>r.product_code===target))return rows
  return rows.filter(r=>r!==moving).map(r=>r.product_code===target?
    {...r,photos:[...r.photos,...moving.photos],selected:false,
      warnings:[...r.warnings,'Check the details against every angle.']}:r)
}
export function measurements(d){
  const weight=byWeight(d.category)&&d.weight_g?Number(d.weight_g):null
  const length=d.category==='Necklaces'&&d.length_value?Number(d.length_value):null
  return {weight_g:weight,weight_basis:weight&&d.category==='Earrings'?d.weight_basis||'':'',
    length_value:length,length_unit:length?d.length_unit||'':''}
}
export function measurementIssue(d){
  if(d.category==='Earrings'&&d.weight_g&&!d.weight_basis)return 'Is this weight per earring or per pair?'
  if(d.category==='Necklaces'&&d.length_value&&!d.length_unit)return 'Choose the confirmed length unit.'
  return ''
}
export function validate(d,publish){
  if(!d.photos.length||d.photos.some(p=>!p.file))return 'Remove or replace unreadable photos.'
  if(d.price!==''&&(!/^\d+(?:\.\d{1,2})?$/.test(d.price)||Number(d.price)<=0||Number(d.price)>9999999999.99))return 'Enter a positive price or leave it blank.'
  if(d.stock!==''&&(!/^\d+$/.test(d.stock)||Number(d.stock)>2147483647))return 'Use a whole stock quantity.'
  for(const key of ['weight_g','length_value']){
    if(d[key]&&!(/^\d+(?:\.\d+)?$/.test(d[key])&&+d[key]>0&&+d[key]<100000))return 'Check the measurement.'
  }
  if(/^demo(?:\s|$)/i.test(d.name.trim()))return 'Choose a name without the reserved Demo prefix.'
  if(!publish)return ''
  if(!d.name.trim()||isPlaceholder(d.name)||d.name.trim()===d.product_code)return 'Enter a real product name.'
  if(!d.category||!categoriesFor(d.collection).includes(d.category))return 'Choose a category.'
  if(!Number(d.stock))return 'Enter stock above zero.'
  return measurementIssue(d)
}
export function productRow(d,publish){
  const published=Boolean(publish&&d.selected)
  const error=validate(d,published)
  if(error)throw Error(error)
  return {product_code:d.product_code,name:d.name.trim()||d.product_code,
    category:d.category||'Uncategorised',collection:d.category?d.collection:'',
    purity:d.category?d.purity:'',price:d.price===''?null:Number(d.price),stock:Number(d.stock||0),
    photo_path:d.photos[0].path,angle_paths:d.photos.slice(1).map(p=>p.path),
    ...measurements(d),published}
}
