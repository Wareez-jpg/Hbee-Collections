export const initialSlides=['cover']
export function visibleSlides(slides){
  const photos=slides.filter(key=>key==='cover'||key.endsWith('.jpg'))
  return photos.length?photos:initialSlides
}

export function startCarousel(count,paused,advance,clock=window,page=document){
  if(paused||count<2)return
  const id=clock.setInterval(()=>{if(!page.hidden)advance()},5500)
  return ()=>clock.clearInterval(id)
}
