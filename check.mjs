import assert from 'node:assert/strict'
let key = crypto.randomUUID()
async function order(qty, id='hoops') {
  const res = await fetch('http://127.0.0.1:5186/api/test-order',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body: JSON.stringify({key,items:[{id,qty}]})
  })
  return {status:res.status,...await res.json()}
}
const first = await order(2)
assert.equal(first.status,200)
assert.equal(first.count,2)
assert.deepEqual(await order(2),first)
assert.equal((await order(1)).status,400)
key = crypto.randomUUID()
for(const qty of [0,-1,2.2,100]) assert.equal((await order(qty)).status,400)
assert.equal((await order(2,'unknown')).status,400)
console.log('Passed',first)

