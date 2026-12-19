export const initialSlides=['cover']
// Preview the original gallery only for the untouched starter slideshow.
// A custom selection, including a single cover, always wins.
export function visibleSlides(slides,previewOriginals=false){
  if(previewOriginals && slides.join(',')==='cover,coin,wave,links,hoops')return slides
  const photos=slides.filter(key=>key==='cover'||key.endsWith('.jpg'))
  return photos.length?photos:initialSlides
}

export function startCarousel(count,paused,advance,clock=window,page=document){
  if(paused||count<2)return
  const id=clock.setInterval(()=>{if(!page.hidden)advance()},5500)
  return ()=>clock.clearInterval(id)
}
