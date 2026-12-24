export function validPhone(value){
  return /^\+?[0-9 ()-]+$/.test(value)&&/^\d{7,15}$/.test(value.replace(/\D/g,''))
}

export function validDelivery(fields){
  const {name,address,city,region}=fields
  return address.length>=5&&[name,city,region,address.replace(/\r?\n/g,' ')].every(value=>
    /[\p{L}\p{N}]/u.test(value)&&!/(?:https?:\/\/|www\.)/i.test(value)&&
    !/\p{Cc}/u.test(value))
}

export function validEmail(value){
  return /^[^@\s<>,;:]+@[^@\s<>,;:]+\.[^@\s<>,;:]+$/.test(value)&&!/\p{Cc}/u.test(value)
}
