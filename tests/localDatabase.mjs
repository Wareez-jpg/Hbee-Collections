import {staffSetup} from '../server/prepareStaff.mjs'
// Run the actual migrations against isolated PostgreSQL. Only the Supabase
// platform tables, roles and auth.uid() are simulated here.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'



export const admin = '00000000-0000-4000-8000-000000000001'
export const other = '00000000-0000-4000-8000-000000000002'

export async function openDatabase(directory){
  const db=new PGlite(directory)
  await db.exec('create table if not exists local_versions(name text primary key)')
  const applied=new Set((await db.query('select name from local_versions')).rows.map(r=>r.name))
  async function once(name,apply){
    if(applied.has(name))return
    await db.transaction(async tx=>{
      await apply(tx)
      await tx.query('insert into local_versions values ($1)',[name])
    })
    applied.add(name)
  }
  await once('platform',tx=>tx.exec(`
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
  create table storage.objects(bucket_id text, name text, photo bytea, primary key(bucket_id,name));
  alter table storage.objects enable row level security;
  grant usage on schema storage,auth to anon,authenticated;
  grant all on storage.objects to anon,authenticated;
`))
  const migrations=new URL('../supabase/migrations/',import.meta.url)
  for(const file of readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort()){
    if(file.endsWith('_staff.sql')){
      await once('owner',tx=>tx.query('insert into public.product_admins(user_id) values ($1)',[admin]))
      await once('staff auth fixture',tx=>tx.exec(`
        create role service_role;
        alter table auth.users add column email text unique, add column email_confirmed_at timestamptz,
          add column invited_at timestamptz, add column encrypted_password text;
        update auth.users set email='owner@example.test',email_confirmed_at=now() where id='${admin}';
        insert into auth.users(id,email,email_confirmed_at) values('00000000-0000-4000-8000-000000000003','legacy@example.test',now());
        insert into product_admins(user_id) values('00000000-0000-4000-8000-000000000003');
      `))
    }
    if(file.endsWith('_session_security.sql'))await once('session fixture',tx=>tx.exec(`
      create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade,
        created_at timestamptz default now(),not_after timestamptz);
      create table auth.mfa_factors(user_id uuid references auth.users on delete cascade,status text);
      create function auth.jwt() returns jsonb language sql stable as $$
        select jsonb_build_object('session_id',coalesce(nullif(current_setting('request.test_sid',true),''),auth.uid()::text),
          'aal',coalesce(nullif(current_setting('request.test_aal',true),''),'aal1')) $$;
      insert into auth.sessions(id,user_id) select id,id from auth.users;
      create function auth.mock_login() returns trigger language plpgsql as $$
        begin insert into auth.sessions(id,user_id) values(new.id,new.id); return new; end $$;
      create trigger mock_login after insert on auth.users for each row execute function auth.mock_login();
    `))
    await once(file,async tx=>{
      // The ledger and SQL must commit together. Remove only the outer transaction.
      let sql=readFileSync(new URL(file,migrations),'utf8')
      if(file.endsWith('_staff.sql'))sql=staffSetup(sql,'owner@example.test','legacy@example.test')
      return tx.exec(sql.replace(/^begin;\s*$/im,'').replace(/commit;\s*$/i,''))
    })
  }
  async function asUser(uid,sql,params=[]){
    return db.transaction(async tx=>{
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[uid||''])
      await tx.exec(uid ? 'set local role authenticated' : 'set local role anon')
      return (await tx.query(sql,params)).rows
    })
  }
  return {db,asUser,once}
}
