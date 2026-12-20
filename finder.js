import {matchesTags} from './attributes.js'
import {currency} from './shopSettings.js'
import {products} from './catalogue.js'

const purposes = {
  gift:/\b(gifts?|presents?|birthday|anniversary|mum|mom|wife|sister|girlfriend|dad|father|husband|brother|boyfriend|partner)\b/,
  everyday:/\b(everyday|every day|daily|casual|work|office)\b/,
  occasion:/\b(occasion|wedding|bridal|party|event|formal|dinner|graduation)\b/
}
const styles = {
  simple:/\b(simple|minimal\w*|classic|dainty|delicate|subtle|understated)\b/,
  statement:/\bstatement\b/,
  bold:/\b(bold|chunky|dramatic|sculpt\w*)\b/,
  elegant:/\b(elegant|dressy|glam\w*|fancy)\b/
}
function match(patterns,text){
  return Object.keys(patterns).find(key=>patterns[key].test(text))
}
function formatter(code){
  return new Intl.NumberFormat('en',{style:'currency',currency:code,currencyDisplay:'narrowSymbol',minimumFractionDigits:0})
}
function priced(p,code){
  return !!code && (!p.currency || p.currency===code) && Number.isFinite(p.price) && p.price>=0
}
export function priceLabel(p,code=currency){
  return priced(p,code)?formatter(code).format(p.price):'Price on request'
}
function budget(text,code){
  if (/^(show (me )?)?(pricier( options)?|more expensive( options)?|remove budget|any budget|no limit|no budget)[.!]?$/.test(text)) return null
  const amounts = [...text.matchAll(/\d[\d,]*(?:\.\d+)?\s*(?:k|thousand|million)?/g)]
  if(!amounts.length && !/under|budget|maximum|less than|up to|afford|cheaper|[₦$£€]/.test(text)) return undefined
  if(!code || amounts.length!==1) return {invalid:true}
  const symbol = formatter(code).formatToParts(1).find(p=>p.type==='currency').value
  const units = text.match(/[₦$£€¥₹₵]|ngn|naira|usd|gbp|eur|dollars?|pounds?|euros?|kes|ghs|zar|cad|aud|inr|aed/g)||[]
  const accepted = [code.toLowerCase(),symbol.toLowerCase()]
  if(code==='NGN') accepted.push('naira')
  if(units.some(u=>!accepted.includes(u))) return {invalid:true}
  const raw=amounts[0][0]
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?\s*(k|thousand|million)?$/.test(raw)) return {invalid:true}
  const max=parseFloat(raw.replaceAll(',','')) * (/million/.test(raw)?1e6:/k|thousand/.test(raw)?1000:1)
  return {max,exclusive:/\b(under|below|less than)\b|<(?![=])/.test(text)}
}

const types=[
  [/\bmen(?:['’]?s)? rings?\b/,["Men’s Rings"]],
  [/\bchic rings?\b/,['Chic Rings']],
  [/\brings?\b/,['Rings','Chic Rings',"Men’s Rings"]],
  [/\bhand ?chains?\b/,['Bracelets/Handchains']],
  [/\bbracelets?\b/,['Bracelets','Bracelets/Handchains']],
  [/\b(?:anklets?|leg ?chains?)\b/,['Anklets','Legchain']],
  [/\bbangles?\b/,['Bangles']],
  [/\bsimple sets?\b/,['Simple Set']],
  [/\b(?:full )?party sets?\b/,['Full Party Set']],
  [/\bsets?\b/,['Full Party Set','Simple Set']],
  [/\bnecklaces?\b/,['Necklaces']],
  [/\bearrings?\b/,['Earrings']],
  [/\bauriz\b/,['AURIZ Gold Bars']],
  [/\bpamp\b/,['PAMP Gold Bars']],
  [/\bgold bars?\b/,['AURIZ Gold Bars','PAMP Gold Bars']]
]

export function respond(input,previous={},list=products,code=currency){
  const raw=input.toLowerCase().trim().replace(/\bear[ -]rings?\b/g,'earrings')
  const clarify=()=>({state:{...previous,asked:true},message:'What would you like to see? You can also enter a budget.',choices:['Necklaces','Earrings','Rings','Show all']})
  if(/^(hi|hello|hey|help|hi hbee|hey hbee|good (morning|afternoon|evening))[!?. ]*$/.test(raw))return clarify()
  // "under 18k" is a price. Only read shorthand as purity before a piece or metal.
  const purity=[...raw.matchAll(/\b(18|21|22|24)\s*(?:karats?|carats?|kt|k(?=\s+(?:gold|studs?|hoops?|necklaces?|earrings?|rings?|bracelets?|bangles?|anklets?|sets?|chains?|pendants?|jewellery)\b))\b(?:\s+gold(?! bars?))?/g)]
    .find(m=>!/(?:under|below|budget|maximum|less than|up to|₦|ngn|<)\s*$/.test(raw.slice(0,m.index)))
  const text=purity?(raw.slice(0,purity.index)+raw.slice(purity.index+purity[0].length)).trim():raw
  const state={...previous}
  const handoff = (topic='question')=>({state,topic})
  if(/\b(custom\w*|bespoke|personal\w*|engrav\w*)\b/.test(text)) return handoff('custom')
  if(/\b(my orders?|track (?:an? )?order|order (?:status|number|problem|issue|help|late)|refund\w*|return\w*|tracking|missing|cancel\w*|damaged|exchange|payment)\b/.test(text)) return handoff('order')
  if(/^(orders?|where is my order)\??$/.test(text))return handoff('order')
  if(/contact|human|whatsapp|instagram|deliver|shipping|arrive|allerg|skin|hypo|purity|karat|carat|(?:pure|real|solid|genuine) gold|platinum|nickel|diamond|waterproof|tarnish|stock|authentic|material|metal|size|pearl|gemstone/.test(text)) return handoff()

  const gold=/\bgold\b(?! bars?\b)/.test(text)
  const silver=/\bsilver\b/.test(text)
  if(silver && (purity || /gold|sterling|925|plated|pure/.test(text)))return handoff()
  if((gold||silver) && /is (it|this|that)|made of|genuine|real|solid/.test(text))return handoff()
  if(silver){state.silver=true;delete state.gold;delete state.purity}
  if(gold||purity||/\bgold bars?\b/.test(text))delete state.silver
  if(gold)state.gold=true
  const request=text.replace(/\b(simple|party) sets?\b/g,'set')
  const purpose=match(purposes,request)
  const style=match(styles,request)
  const named=list.find(p=>p.name && raw===p.name.toLowerCase())
  const category=types.find(([pattern])=>pattern.test(text))?.[1]
  const keyword=text.replace(/(leg|hand) chains?/g,'').match(/\b(hoop|pendant|coin|wave|link|stud|chain|choker|cuff|stack|drop)s?\b/)?.[1]
  const event=request.match(/\b(wedding|birthday|party)\b/)?.[1]
  const audience=text.match(/\b(men|women|unisex)\b(?!['’]?s? rings?\b)/)?.[1]
  if(purity)state.purity=purity[1]+'k'
  if(audience)state.audience=audience
  if(purpose||event)state.event=event
  if(text==='any style')delete state.style
  const limit=budget(text,code)
  if(limit!==undefined) state.limit=limit
  if(purpose) state.purpose=event==='birthday'&&!/gifts?|presents?/.test(text)?'occasion':purpose
  if(style) state.style=style
  if(category || keyword || named){
    state.named=named?.name
    state.category=category
    state.keyword=keyword
  }
  if(/\b(watches|watch|brooch\w*|tiaras?|nose rings?|toe rings?|hair clips?)\b/.test(text)) state.category=[]
  else if(!named&&!silver&&!gold&&!audience&&!purity&&!purpose&&!style&&!category&&!keyword&&limit===undefined&&!/any style|show all|surprise me|jewellery|jewelry/.test(text)) return previous.asked?handoff():clarify()

  const noMatch = message=>({state,message,items:[]})
  if(state.limit?.invalid) return noMatch(code?
    'I can’t verify a match within that budget. Enter one amount in '+code+' or contact Hbee.':
    'I can’t verify a match within your budget. The shop hasn’t configured prices and currency yet.')
  const matches=list.filter(p=>{
    if(p.published===false || p.archived || p.hidden || p.soldOut || p.available===false || p.stock<=0) return false
    if(!p.demo && !(Number.isInteger(p.stock) && p.stock>0)) return false
    if(state.named && p.name!==state.named)return false
    if(state.category && !state.category.includes(p.category)) return false
    if(state.silver && p.collection!=='silver')return false
    if(state.gold && p.collection==='silver')return false
    if(state.gold && !p.collection && !p.purity && !/\bgold\b/i.test(p.name||''))return false
    if(state.keyword && !(p.name+' '+p.description).toLowerCase().includes(state.keyword)) return false
    if(!matchesTags(p,state))return false
    if(!state.limit) return true
    if(!priced(p,code)) return false
    return state.limit.exclusive?p.price<state.limit.max:p.price<=state.limit.max
  })
  if(!matches.length) return noMatch(state.limit?'No listed piece matches within your budget.':'I couldn’t find a matching piece in this collection.')
  const choices=Object.keys(styles).filter(s=>matches.some(p=>matchesTags(p,{style:s})) && matches.some(p=>!matchesTags(p,{style:s})))
  if(!text.includes("any style") && !state.asked && !state.style && matches.length>1 && choices.length>0){
    return {state:{...state,asked:true},message:'Which style feels right?',choices:[...choices,'Any style']}
  }
  const items=matches.sort((a,b)=>Number(!!a.demo)-Number(!!b.demo)).slice(0,3)
  return {state,items,message:items.some(p=>p.demo)?
    'Preview ideas only. Demo pieces have no confirmed availability.':'Here are my picks for you.'}
}

