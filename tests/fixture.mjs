// Run the actual migrations against isolated PostgreSQL. Only the Supabase
// platform tables, roles and auth.uid() are simulated here.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'


export const db = new PGlite()
export const admin = '00000000-0000-4000-8000-000000000001'
export const other = '00000000-0000-4000-8000-000000000002'
await db.exec(`
  create role anon;
  create role authenticated;
  create schema auth;
  create table auth.users(id uuid primary key);
  insert into auth.users values ('${admin}'), ('${other}');
  create function auth.uid() returns uuid language sql stable as
    $$select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid$$;
  create schema storage;
  create table storage.buckets(id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects(bucket_id text, name text, primary key(bucket_id,name));
  alter table storage.objects enable row level security;
  grant usage on schema storage,auth to anon,authenticated;
  grant all on storage.objects to anon,authenticated;
`)
const migrations = new URL('../supabase/migrations/',import.meta.url)
for (const file of readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(new URL(file,migrations),'utf8'))
}
export async function asUser(uid,sql,params=[]){
  return db.transaction(async tx=>{
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[uid||''])
    await tx.exec(uid ? 'set local role authenticated' : 'set local role anon')
    return (await tx.query(sql,params)).rows
  })
}
await db.query('insert into public.product_admins(user_id) values ($1)',[admin])
