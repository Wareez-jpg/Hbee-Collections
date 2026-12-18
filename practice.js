// Local sample server only. Never expose a practice switch in a hosted build.
export const canPractise=import.meta.env?.DEV===true && import.meta.env?.VITE_PRACTICE===true
export const practising=canPractise && sessionStorage.getItem('hbee-practice')==='yes'
export function switchPractice(on){
  if(!canPractise)return
  if(on)sessionStorage.setItem('hbee-practice','yes')
  else sessionStorage.removeItem('hbee-practice')
  sessionStorage.removeItem('attempt')
  location.replace(location.pathname+location.search+(on?'#shop':'#admin'))
  location.reload()
}
