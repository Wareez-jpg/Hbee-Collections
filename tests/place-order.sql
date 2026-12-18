-- Installed only in the disposable PostgreSQL fixture. Never exposed via PostgREST.
create function place_test_order(token uuid, cart jsonb, buyer jsonb, area_id uuid, quoted_fee numeric)
returns jsonb language plpgsql as $$
declare
  fingerprint text := encode(sha256(convert_to(jsonb_build_array(cart,buyer,area_id,quoted_fee)::text,'UTF8')),'hex');
  sale orders;
  zone delivery_areas;
  piece products;
  line record;
  amount numeric := 0;
begin
  perform pg_advisory_xact_lock(hashtext(token::text));
  select * into sale from orders where attempt=token;
  if found then
    if sale.request_hash <> fingerprint then raise exception 'Different request'; end if;
  else
    if jsonb_typeof(cart) is distinct from 'array' or jsonb_array_length(cart) not between 1 and 40
      or (select count(distinct id) from jsonb_to_recordset(cart) as c(id uuid)) <> jsonb_array_length(cart)
    then raise exception 'Invalid bag'; end if;
    select * into strict zone from delivery_areas where id=area_id and active for share;
    if zone.fee is distinct from quoted_fee then raise exception 'Fee changed'; end if;
    -- Lock in stable order. Validate client quotes against current prices before reserving.
    for line in select * from jsonb_to_recordset(cart) as c(id uuid,qty int,price numeric) order by id loop
      select * into strict piece from products where id=line.id and published and not archived and not demo for update;
      if piece.price is null or piece.price is distinct from line.price or line.qty is null
        or line.qty not between 1 and least(99,piece.stock) then raise exception 'Check bag'; end if;
      amount := amount + piece.price * line.qty;
      update products set stock=stock-line.qty where id=line.id;
    end loop;
    insert into orders(attempt,request_hash,customer,email,phone,address,area,delivery_fee,subtotal)
      values(token,fingerprint,trim(buyer->>'name'),trim(buyer->>'email'),trim(buyer->>'phone'),
        trim(buyer->>'address'),zone.name,zone.fee,amount) returning * into sale;
    insert into order_items(order_id,product_id,name,quantity,unit_price)
      select sale.id,p.id,p.name,c.qty,p.price from jsonb_to_recordset(cart) as c(id uuid,qty int)
        join products p on p.id=c.id;
    insert into order_events(order_id,status) values(sale.id,'Received');
  end if;
  return jsonb_build_object('reference',sale.reference,'total',sale.total,'payment',sale.payment);
end;
$$;
revoke all on function place_test_order(uuid,jsonb,jsonb,uuid,numeric) from public,anon,authenticated;
