// Only assign a collection when the owner has confirmed it.
export const collections = [
  {id:'18k', title:'18 Karat Gold', categories:[
    'Necklaces','Earrings','Bracelets/Handchains','Simple Set','Full Party Set',
    'Bangles','Chic Rings',"Men’s Rings",'Anklets','Pendants','Rings'
  ]},
  {id:'21k-22k', title:'21/22 Karat Gold', categories:[
    'Necklaces','Earrings','Bracelets','Rings','Legchain','Pendants','Simple Set','Full Party Set'
  ]},
  {id:'24k', title:'24 Karat Gold Bars', categories:['AURIZ Gold Bars','PAMP Gold Bars']},
  {id:'silver',title:'Silver Jewellery',categories:['Necklaces','Earrings','Bracelets','Rings','Pendants','Anklets','Bangles']}
]
export const unassigned = ['Necklaces','Earrings','Bracelets','Rings','Pendants']
export const groupFor = id => collections.find(group=>group.id===id)
export const slug = label => label.toLowerCase().replaceAll('’','').replace(/[^a-z0-9]+/g,'-')
export const shopLink = (category,group) => '#shop/'+(group?group.id+'/':'')+slug(category)
export function section(route){
  const [,key,child]=route.split('/')
  const group=groupFor(key)
  const name=group?child:key
  const choices=group?.categories || [...unassigned,...collections.flatMap(g=>g.categories)]
  const category=name && choices.find(c=>slug(c)===name.toLowerCase())
  return {group,category, matches:product=>
    (!group || product.collection===group.id) && (!name || product.category===category)}
}
