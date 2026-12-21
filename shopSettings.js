const code=import.meta.env?.VITE_STORE_CURRENCY?.trim().toUpperCase() || 'NGN'
export const currency = /^[A-Z]{3}$/.test(code||'') ? code : ''
export const quickOptions = [
  {label:'Find a gift', intent:'gift'},
  {label:'Everyday jewellery', intent:'everyday'},
  {label:'Something for an occasion', intent:'occasion'},
  {label:'Contact us', intent:'contact'}
]
