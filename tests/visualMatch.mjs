import assert from 'node:assert/strict'
import {side,signature,distance,rankPieces} from '../visualMatch.js'

// Synthetic pixels make ranking deterministic without private photos or a browser.
function sample(colour,shape){
  const image=new Uint8ClampedArray(side*side*4)
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    const radius=Math.hypot(x-side/2,y-side/2)
    const inside=shape==='ring'?radius>10&&radius<15:Math.abs(x-side/2)<4
    image.set(inside?[...colour,255]:[250,250,250,255],(y*side+x)*4)
  }
  return signature(image)
}
const target=sample([230,170,40],'ring')
const near=sample([233,171,44],'ring')
const shapeChange=sample([230,170,40],'chain')
const colourChange=sample([95,100,104],'ring')
assert.equal(distance(target,target),0)
assert.ok(distance(target,near)<distance(target,shapeChange))
assert.ok(distance(target,near)<distance(target,colourChange))
assert.equal(distance(target,colourChange),distance(colourChange,target))
const pieces=['missing','chain','ring','similar'].map(photo_path=>({photo_path}))
const scores=new Map([['chain',distance(target,shapeChange)],['ring',0],['similar',distance(target,near)]])
assert.deepEqual(rankPieces(pieces,scores).map(p=>p.photo_path),['ring','similar','chain','missing'])
assert.equal(pieces[0].photo_path,'missing')
assert.deepEqual(rankPieces(pieces,new Map()),pieces)
assert.throws(()=>signature([]))
console.log('PASS: local image similarity, shape, colour, unreadable covers and stable catalogue order')
