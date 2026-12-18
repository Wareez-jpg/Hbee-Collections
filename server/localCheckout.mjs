// This server only listens on loopback. All tabs share one request budget.
export function checkoutLimit(now=Date.now){
  const attempts=[]
  return function retryAfter(){
    const time=now()
    while(attempts.length && attempts[0]<=time-60000)attempts.shift()
    if(attempts.length>=10)return Math.ceil((attempts[0]+60000-time)/1000)
    attempts.push(time)
    return 0
  }
}

// Commit the stock change and the private receipt together.
export function saveTestOrder(db,{token,cart,buyer,area_id,quoted_fee}){
  return db.transaction(async tx=>{
    const [{receipt}]=(await tx.query('select place_test_order($1,$2,$3,$4,$5) as receipt',
      [token,JSON.stringify(cart),JSON.stringify(buyer),area_id,quoted_fee])).rows
    const [tracking]=(await tx.query(`
      select l.token from hbee_private.tracking_links l
      join orders o on o.id=l.order_id
      where o.attempt=$1 and l.expires_at>now()`,[token])).rows
    if(!tracking)throw Error('Tracking unavailable')
    return {...receipt,link:tracking.token}
  })
}
