const code=import.meta.env?.VITE_STORE_CURRENCY?.trim().toUpperCase() || 'NGN'
export const currency = /^[A-Z]{3}$/.test(code||'') ? code : ''
export const instagram = 'https://www.instagram.com/hbeecollections/'
export const instagramChat = 'https://ig.me/m/hbeecollections'
export const phone = '+234 813 672 9146'
export const call = 'tel:'+phone.replaceAll(' ','')
export const approvedWhatsApp = phone.replace(/\D/g,'')
export const whatsapp = /^[1-9]\d{6,14}$/.test(approvedWhatsApp) ? 'https://wa.me/'+approvedWhatsApp : ''
export const quickOptions = [
  {label:'Find a gift', intent:'gift'},
  {label:'Everyday jewellery', intent:'everyday'},
  {label:'Something for an occasion', intent:'occasion'},
  {label:'Contact Hbee', intent:'contact'}
]
export const caption = 'Hub of affordable luxury gold and silver jewellery'
