import {readFileSync,writeFileSync} from 'node:fs'

export function staffSetup(sql,owner,developer){
  if(![owner,developer].every(email=>/^[a-z0-9._+-]+@[a-z0-9.-]+$/i.test(email))||
    owner.toLowerCase()===developer.toLowerCase())throw Error('Two distinct existing account emails required.')
  if(!/^begin;/i.test(sql)||!/commit;\s*$/i.test(sql))throw Error('Unexpected migration')
  return sql.replace(/^begin;/i,()=>`begin;
set local lock_timeout='5s';
set local app.approved_owner_email='${owner}';
set local app.approved_developer_email='${developer}';
lock table public.product_admins in access exclusive mode;
do $$
begin
  if (select count(*) from public.product_admins)<>2 then
    raise exception 'Expected exactly two existing admins. Review memberships first.';
  end if;
  if (select count(distinct lower(u.email)) from auth.users u join public.product_admins a on a.user_id=u.id
    where lower(u.email) in (lower(current_setting('app.approved_owner_email')),lower(current_setting('app.approved_developer_email')))
    and u.email_confirmed_at is not null)<>2 then
    raise exception 'Both confirmed accounts must already be admins.';
  end if;
  perform u.id from auth.users u join public.product_admins a on a.user_id=u.id
    where lower(u.email) in (lower(current_setting('app.approved_owner_email')),lower(current_setting('app.approved_developer_email')))
    and u.email_confirmed_at is not null for update of u;
end $$;`).replace(/commit;\s*$/i,()=>`
do $$
begin
  if (select count(*) from public.product_admins a join auth.users u on u.id=a.user_id
    where a.status='active' and u.email_confirmed_at is not null and
      ((a.staff_role='owner' and lower(u.email)=lower(current_setting('app.approved_owner_email'))) or
       (a.staff_role='developer' and lower(u.email)=lower(current_setting('app.approved_developer_email')))))<>2
    or (select count(*) from public.product_admins where staff_role='owner')<>1 then
    raise exception 'Account check failed. No changes committed.';
  end if;
end $$;
select u.email,a.staff_role,a.status from public.product_admins a join auth.users u on u.id=a.user_id;
commit;
`)
}
if(process.argv[1]?.endsWith('prepareStaff.mjs')){
  const sql=readFileSync(new URL('../supabase/migrations/20261222000100_staff.sql',import.meta.url),'utf8')
  writeFileSync(new URL('../.env.staff.sql',import.meta.url),staffSetup(sql,...process.argv.slice(2)),{flag:'wx'})
}
