// The sample sheet has four photos. Set image to a single /filename.jpg
// in public/ to replace a tile. Only explicitly marked demos can be ordered.
export const products = [
  { id:'hoops', category:'Earrings', name:'Sculpted Hoops', tile:'left top', demo:true,
    styles:['bold'], for:['gift','occasion'], reason:'The sculpted curves make a statement.',
    description:'A curved pair of hoops with a soft, rippled finish.' },
  { id:'coin', category:'Necklaces', name:'Necklace and Coin Pendant', tile:'right top', demo:true,
    styles:['simple','elegant'], for:['gift','occasion','everyday'], reason:'A delicate chain keeps the pendant understated.',
    description:'A detailed round pendant on a delicate chain.' },
  { id:'wave', category:'Rings', name:'Wave Ring Duo', tile:'left bottom', demo:true,
    styles:['bold','elegant'], for:['occasion','everyday','gift'], reason:'The two bands create a layered look.',
    description:'Two flowing bands that nest together.' },
  { id:'links', category:'Bracelets', name:'Oval Link Bracelet', tile:'right bottom', demo:true,
    styles:['simple'], for:['everyday','gift'], reason:'Clean oval links are easy to pair with other pieces.',
    description:'Open oval links with a simple clasp.' }
]
export const categories = [...new Set(products.map(p => p.category))]
export const findProduct = id => products.find(p => p.id === id)
export const limit = 99 // input limit only, unrelated to inventory

// Styling suggestions for the sample photos only.
