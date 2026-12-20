import assert from 'node:assert/strict'
import {respond,priceLabel} from './finder.js'
import {products} from './catalogue.js'
const gift=respond('find a gift')
assert.ok(gift.choices)
assert.equal(respond('any style',gift.state).items.length,3)
const query='I need a simple necklace for a wedding under ₦30,000'
assert.deepEqual(respond(query).items,[])
assert.deepEqual(respond('anklet').items,[])
assert.equal(respond('custom ring').topic,'custom')
assert.equal(respond('my order is late').topic,'order')
assert.equal(respond('is it hypoallergenic?').topic,'question')
const item={...products[1],demo:false,stock:1,price:29999}
assert.equal(priceLabel(item),'₦29,999')
assert.equal(priceLabel({...item,price:null}),'Price on request')
const fixtures=[item,{...item,price:30000},{...item,price:30001},{...item,price:null},{...item,stock:0},{...item,stock:undefined},{...item,hidden:true}]
const find=(text,state)=>respond(text,state,fixtures,'NGN')
assert.deepEqual(find(query).items,[item])
assert.deepEqual(find('up to 30k').items,fixtures.slice(0,2))
assert.deepEqual(find('simple',find('under 30000').state).items,[item])
assert.deepEqual(find('under £30000').items,[])
assert.deepEqual(find('show pricier options',find('under 20k').state).items,fixtures.slice(0,3))
assert.match(priceLabel(item,'NGN'),/29,999/)
console.log('Finder checks passed')

const extra=["Men’s Rings","Chic Rings","Anklets","Full Party Set","Simple Set","PAMP Gold Bars"].map(category=>({category,stock:1}))
for(const piece of extra)assert.deepEqual(respond(piece.category,{},extra).items,[piece])

const {collections,shopLink,section}=await import('./collections.js')
for(const group of collections){
  for(const category of group.categories){
    const route=section(shopLink(category,group).slice(1))
    assert.ok(route.matches({collection:group.id,category}))
    assert.ok(!route.matches({collection:'',category}))
  }
}
console.log('PASS: all collection links and unassigned product exclusion')

const hoops={name:'Small Gold Hoop Earrings',category:'Earrings',price:20000,stock:2}
const silver={...hoops,name:'Pearl hoops',collection:'silver'}
const assortment=[hoops,silver]
const silverResult=respond('silver earrings under 25k',{},assortment,'NGN')
assert.deepEqual(silverResult.items,[silver])
assert.deepEqual(respond('gold',silverResult.state,assortment,'NGN').items,[hoops])
assert.equal(respond('is this sterling silver?',{},assortment).topic,'question')
const rejected=[{...hoops,published:false},{...hoops,archived:true},{...hoops,stock:0}]
const ask=input=>respond(input,{},[hoops,...rejected])
assert.deepEqual(ask('Small Gold Hoop Earrings').items,[hoops])
assert.deepEqual(ask('I want to order gold hoop ear rings under 21k').items,[hoops])
assert.deepEqual(ask('gold earrings under 20k').items,[])
assert(ask('hello').choices.includes('Earrings'))
assert.equal(ask('is this real gold?').topic,'question')
assert.equal(ask('contact').topic,'question')
console.log('PASS: gold searches, natural shopping requests and contact')
