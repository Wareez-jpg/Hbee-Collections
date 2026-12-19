import assert from 'node:assert/strict'
import {canAddToBag,shopPieces,deliveryChoices} from '../storefront.js'
import {priceLabel} from '../finder.js'

const product={name:'Necklace',photo_path:'file.jpg',price:null,stock:1,published:true,demo:false}
const entries=[product,{...product,description:'Placeholder text'}]
for(const name of ['Test necklace','Demo Pendant','demo-01','Sample Hoops','Ring (test)','Dummy','TEST_2']){
  entries.push({...product,name})
}
for(const hidden of [{stock:0},{demo:true},{published:false},{archived:true},{photo_path:null}]){
  entries.push({...product,...hidden})
}
const visible=shopPieces(entries)
assert.deepEqual(visible,[product,{...product,description:''}])
assert.equal(priceLabel(visible[0]),'Price on request')
assert.equal(entries[1].description,'Placeholder text')
const area={name:'Area 1',active:true}
assert.deepEqual(deliveryChoices([{name:'Test area',active:true},area,{...area,active:false}]),[area])
console.log('PASS: storefront filters practice content without changing admin records')

assert.deepEqual(shopPieces(entries,true).map(p=>p.name),['Test necklace'])
assert.deepEqual(deliveryChoices([{name:'Test area',active:true},area],true).map(z=>z.name),['Test area'])

const priced={...product,price:12500}
assert.equal(canAddToBag(priced),true)
for(const change of [{price:null},{price:0},{price:-1},{price:NaN},{stock:0},{published:false},{demo:true},{archived:true}]){
  assert.equal(canAddToBag({...priced,...change}),false)
}
console.log('PASS: only published, priced and available pieces can enter a bag')
