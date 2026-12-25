// Fixed size keeps per-photo comparisons inexpensive. The centre and edges
// receive more weight than flat backgrounds common in jewellery photography.
export const side=48
function normalize(bins){
  const total=bins.reduce((sum,n)=>sum+n,0)||1
  return bins.map(n=>n/total)
}

export function signature(rgba){
  if(rgba.length!==side*side*4)throw Error('Unexpected image size')
  const colours=Array(16).fill(0),shape=Array(16).fill(0),texture=Array(9).fill(0)
  const grey=i=>(rgba[i]*3+rgba[i+1]*6+rgba[i+2])/10
  for(let y=1;y<side-1;y++)for(let x=1;x<side-1;x++){
    const i=(y*side+x)*4
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2]
    const high=Math.max(r,g,b),range=high-Math.min(r,g,b)
    const dx=grey(i+4)-grey(i-4),dy=grey(i+side*4)-grey(i-side*4)
    const edge=Math.hypot(dx,dy)
    const radius=Math.hypot(x-side/2,y-side/2)/side
    const weight=1/(1+8*radius*radius)
    let bin=Math.min(3,Math.floor(high/64))
    if(range>18&&range>high*0.13){
      const hue=high===r?(g-b)/range:high===g?2+(b-r)/range:4+(r-g)/range
      bin=4+Math.round((hue+6)*2)%12
    }
    colours[bin]+=weight*(0.12+edge/80)
    shape[Math.floor(y*4/side)*4+Math.floor(x*4/side)]+=edge
    const direction=Math.round(Math.atan2(dy,dx)*8/Math.PI+8)%8
    texture[edge<15?8:direction]+=weight
  }
  return [colours,shape,texture].map(normalize)
}

export function distance(a,b){
  const weights=[0.42,0.38,0.20]
  return a.reduce((total,bins,i)=>total+weights[i]*bins.reduce((sum,value,j)=>
    sum+Math.abs(value-b[i][j]),0),0)
}

export function rankPieces(pieces,scores){
  return [...pieces].sort((a,b)=>(scores.get(a.photo_path)??Infinity)-(scores.get(b.photo_path)??Infinity))
}
