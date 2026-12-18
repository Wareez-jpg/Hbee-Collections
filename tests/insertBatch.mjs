// Match PostgREST's single multi-row insert. Unspecified columns keep their defaults.
const columns='product_code,name,category,collection,purity,stock,price,published,photo_path,angle_paths,weight_g,weight_basis,length_value,length_unit'
export function insertBatch(query,products){
  return query('insert into products('+columns+') select '+columns+
    ' from jsonb_populate_recordset(null::public.products,$1::jsonb) returning id',[JSON.stringify(products)])
}
