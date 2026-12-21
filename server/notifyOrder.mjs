import {sendMail,ownerMessage} from './ownerEmail.mjs'
import {sendUnpaidReceipt} from './unpaidReceipt.mjs'

// Retry a temporary failure once with the same Resend key. Never log addresses or request bodies.
export async function notifyOrder(saved,email,settings,shop,request=fetch,log=console.info,
  pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
  // Leave time for database work within the checkout page's 25-second timeout.
  const deadline=AbortSignal.timeout(10000)
  const transport=(url,opts)=>request(url,{...opts,signal:deadline})
  async function attempt(channel,send){
    let outcome
    try{
      outcome=await send()
      if(outcome?.retry&&!deadline.aborted){
        await pause(1200)
        outcome=await send()
      }
    }catch{outcome={failure:'message creation failed'}}
    log('Hbee email',saved.reference,channel,outcome?.id?'accepted':outcome?.skipped||outcome?.failure||'no result')
    return outcome||{}
  }
  const {key,to}=settings
  const owner=attempt('owner',()=>sendMail({key,to,brand:settings.brand},
    ownerMessage({...saved,payment:'test'},saved.items,shop,settings.brand),'hbee/unpaid/'+saved.id,transport))
  const receipt=attempt('receipt',()=>sendUnpaidReceipt(saved,email,settings,transport))
  await Promise.all([owner,receipt])
  return owner
}
