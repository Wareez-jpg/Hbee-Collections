import assert from 'node:assert/strict'
import {shopPieces,deliveryChoices} from '../storefront.js'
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
