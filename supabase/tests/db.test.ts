import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(readFileSync(new URL('./prelude.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../migrations/0002_social_profile.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../migrations/0003_entitlements.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../migrations/0004_push.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../migrations/0005_public_profiles.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../migrations/0006_preview_quota.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../migrations/0007_moderation.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../migrations/0008_apple_tokens.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../migrations/0009_social.sql', import.meta.url), 'utf8'));

const U: Record<string, string> = {
  nicole: '11111111-1111-1111-1111-111111111111',
  mom: '22222222-2222-2222-2222-222222222222',
};
for (const id of Object.values(U)) await db.query('insert into auth.users(id) values ($1)', [id]);

type Who = string;
// Run as a Supabase role with RLS on. Each call is its own transaction.
async function as<T = any>(who: Who, sql: string, params: any[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${who === 'anon' ? 'anon' : 'authenticated'}`);
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [who === 'anon' ? '' : U[who]]);
    return (await tx.query<T>(sql, params)).rows;
  });
}
const fails = async (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e: any) => re.test(String(e?.message)));
const mkList = (who: Who, name: string) => as(who, 'insert into lists(name) values ($1) returning id', [name]).then((r) => r[0].id as string);
const mkItem = (who: Who, list: string, title: string) => as(who, 'insert into items(list_id,title,brand,price) values ($1,$2,$3,10) returning id', [list, title, 'Nike']).then((r) => r[0].id as string);

test('signup creates profile + address', async () => {
  assert.equal((await as('nicole', 'select id from profiles where id = auth.uid()')).length, 1);
  assert.equal((await as('nicole', 'select * from addresses')).length, 1);
});

test('free plan: 3 active lists, archive frees a slot, archived items are unlimited', async () => {
  const [a, b, c] = [await mkList('nicole', 'A'), await mkList('nicole', 'B'), await mkList('nicole', 'C')];
  await fails(mkList('nicole', 'D'), /3 active lists/);
  await as('nicole', 'update lists set archived = true where id = $1', [a]);
  const d = await mkList('nicole', 'D');
  await fails(as('nicole', 'update lists set archived = false where id = $1', [a]), /3 active lists/);
  for (let i = 0; i < 30; i++) await as('nicole', 'insert into items(list_id,title,archived) values ($1,$2,true)', [b, `x${i}`]);
  assert.equal((await as('nicole', 'select count(*)::int n from items where archived')).at(0)!.n, 30);
  for (const id of [b, c, d, a]) await as('nicole', 'delete from lists where id = $1', [id]);
});

test('client cannot grant itself plus, or make private lists', async () => {
  await fails(as('nicole', 'update profiles set is_plus = true where id = auth.uid()'), /permission denied/);
  await fails(as('nicole', `insert into lists(name, visibility) values ('S','private')`), /plus/);
});

test('users cannot read or write each other\'s data; addresses are never public', async () => {
  const l = await mkList('nicole', 'Birthday');
  await mkItem('nicole', l, 'Sneakers');
  assert.equal((await as('mom', 'select * from items')).length, 0);          // strangers have no direct table access
  assert.equal((await as('mom', 'select * from addresses where owner_id = $1', [U.nicole])).length, 0);
  await fails(as('mom', 'insert into items(list_id,title) values ($1,$2)', [l, 'hijack']), /does not belong/);
  assert.equal((await as('mom', 'update lists set name = $1 where id = $2 returning id', ['x', l])).length, 0);
  await fails(as('anon', 'select access_code from lists'), /permission denied/);
  await fails(as('anon', 'select id from lists'), /permission denied/);       // public lists are served only by get_public_profile
  await db.query('delete from lists');
});

test('share -> buyer without account -> fulfil, first writer wins, idempotent', async () => {
  const l = await mkList('nicole', 'Birthday');
  const [i1, i2, i3] = [await mkItem('nicole', l, 'Shoes'), await mkItem('nicole', l, 'Hoodie'), await mkItem('nicole', l, 'Mug')];
  await fails(as('nicole', 'select create_share($1)', [l]), /address required/);
  await as('nicole', `update addresses set name='Nicole', line1='1 Main St', city='Austin', region='TX', postal='78701' where owner_id = auth.uid()`);
  const tok = (await as('nicole', 'select create_share($1) t', [l]))[0].t as string;
  assert.match(tok, /^[0-9a-f]{32}$/);

  const view = (await as('anon', 'select get_shared($1) v', [tok]))[0].v;
  assert.equal(view.items.length, 3);
  assert.equal(view.ships.line1, '1 Main St');
  await fails(as('anon', 'select * from shares'), /permission denied/);
  await fails(as('anon', 'select * from fulfilments'), /permission denied/);

  const r1 = (await as('anon', 'select fulfil_share($1,null,$2,$3,$4) r', [tok, [i1, i2], [i3], 'key-aaaaaaaa']))[0].r;
  assert.deepEqual([r1.purchased.length, r1.declined.length, r1.alreadyTaken.length], [2, 1, 0]);
  const again = (await as('anon', 'select fulfil_share($1,null,$2,$3,$4) r', [tok, [i1, i2], [i3], 'key-aaaaaaaa']))[0].r;
  assert.deepEqual(again, r1);                                                // retry is a no-op

  const second = (await as('anon', 'select fulfil_share($1,null,$2,$3,$4) r', [tok, [i1], [], 'key-bbbbbbbb']))[0].r;
  assert.deepEqual(second.alreadyTaken, [i1]);                                // someone else already bought it

  const mine = await as('nicole', 'select title,status from items order by title');
  assert.deepEqual(mine.map((r) => `${r.title}:${r.status}`), ['Hoodie:purchased', 'Mug:declined', 'Shoes:purchased']);
  // relist puts the declined item back in front of buyers
  await as('nicole', `update items set status='wanted' where title='Mug'`);
  assert.equal((await as('anon', 'select get_shared($1) v', [tok]))[0].v.items.length, 1);
  // buyers cannot touch another list's items with a valid token
  const other = await mkList('mom', 'Moms');
  const oi = await mkItem('mom', other, 'Scarf');
  const x = (await as('anon', 'select fulfil_share($1,null,$2,$3,$4) r', [tok, [oi], [], 'key-cccccccc']))[0].r;
  assert.deepEqual(x.alreadyTaken, [oi]);
  assert.equal((await as('mom', 'select status from items where id = $1', [oi]))[0].status, 'wanted');

  await as('nicole', 'select revoke_share($1)', [tok]);
  assert.equal((await as('anon', 'select get_shared($1) v', [tok]))[0].v.error, 'not_found');
  await db.query('delete from lists');
});

test('private lists need the code, lock after repeated misses, and the code rotates when made private', async () => {
  await db.query('update profiles set is_plus = true where id = $1', [U.nicole]);
  const l = await mkList('nicole', 'Registry');
  const publicCode = (await as('nicole', 'select access_code c from lists where id = $1', [l]))[0].c;
  await as('nicole', `update lists set visibility='private' where id = $1`, [l]);
  const code = (await as('nicole', 'select access_code c from lists where id = $1', [l]))[0].c;
  assert.notEqual(code, publicCode);
  await as('nicole', `update addresses set line1='1 Main', postal='78701' where owner_id = auth.uid()`);
  const tok = (await as('nicole', 'select create_share($1) t', [l]))[0].t;
  const get = async (c: string | null) => (await as('anon', 'select get_shared($1,$2) v', [tok, c]))[0].v;
  assert.equal((await get(null)).error, 'code_required');
  assert.equal((await get(publicCode)).error, 'bad_code');
  assert.equal((await get(code.toLowerCase())).listName, 'Registry');
  for (let i = 0; i < 10; i++) await get('WRONG1');
  assert.equal((await get(code)).error, 'locked');
  await fails(as('anon', 'select id from lists'), /permission denied/);
  await db.query('delete from lists');
});

test('delete_account removes everything', async () => {
  await mkList('mom', 'Gone');
  await as('mom', 'select delete_account()');
  assert.equal((await db.query('select 1 from profiles where id = $1', [U.mom])).rows.length, 0);
  assert.equal((await db.query('select 1 from lists')).rows.length, 0);
});

test('social sign-up seeds profile name from provider metadata', async () => {
  const g = '33333333-3333-3333-3333-333333333333', e = '44444444-4444-4444-4444-444444444444';
  await db.query(`insert into auth.users(id, raw_user_meta_data) values ($1, '{"full_name":"Nick Clark","avatar_url":"x"}'), ($2, null)`, [g, e]);
  assert.equal((await db.query<any>('select name from profiles where id = $1', [g])).rows[0].name, 'Nick Clark');
  assert.equal((await db.query<any>('select name from profiles where id = $1', [e])).rows[0].name, '');
  assert.equal((await db.query('select 1 from addresses where owner_id = $1', [g])).rows.length, 1);
});

test('entitlement: only the service role can change it; stale events are ignored', async () => {
  const u = '55555555-5555-5555-5555-555555555555';
  await db.query('insert into auth.users(id) values ($1)', [u]);
  const asRole = (role: string, sql: string, params: any[] = []) => db.transaction(async (tx) => { await tx.exec(`set local role ${role}`); return (await tx.query<any>(sql, params)).rows; });
  await assert.rejects(asRole('authenticated', 'select apply_entitlement($1, true, 1)', [u]), /permission denied/);
  await assert.rejects(asRole('anon', 'select apply_entitlement($1, true, 1)', [u]), /permission denied/);
  const plus = async () => (await db.query<any>('select is_plus from profiles where id = $1', [u])).rows[0].is_plus;
  assert.equal((await asRole('service_role', 'select apply_entitlement($1, true, 100) r', [u]))[0].r, true);
  assert.equal(await plus(), true);
  assert.equal((await asRole('service_role', 'select apply_entitlement($1, false, 50) r', [u]))[0].r, false); // older event
  assert.equal(await plus(), true);
  assert.equal((await asRole('service_role', 'select apply_entitlement($1, true, 100) r', [u]))[0].r, false); // replay
  await asRole('service_role', 'select apply_entitlement($1, false, 200)', [u]);
  assert.equal(await plus(), false);
  assert.equal((await asRole('service_role', 'select apply_entitlement(gen_random_uuid(), true, 5) r'))[0].r, false); // unknown user
});

test('lapsed plus keeps existing private lists private and editable, blocks new ones', async () => {
  const u = '66666666-6666-6666-6666-666666666666';
  U.lapse = u;
  await db.query('insert into auth.users(id) values ($1)', [u]);
  await db.query('update profiles set is_plus = true where id = $1', [u]);
  const a = (await as('lapse', `insert into lists(name, visibility) values ('Reg','private') returning id`))[0].id;
  const lists = [a];
  for (const n of ['B', 'C', 'D']) lists.push((await as('lapse', 'insert into lists(name) values ($1) returning id', [n]))[0].id);
  await db.query('update profiles set is_plus = false where id = $1', [u]);                       // subscription lapses
  await as('lapse', `update lists set name = 'Registry' where id = $1`, [a]);               // still editable
  await as('lapse', `update lists set archived = true where id = $1`, [a]);                 // archive/restore blocked only by the 3-list rule
  await fails(as('lapse', 'update lists set archived = false where id = $1', [a]), /3 active lists/);
  await as('lapse', 'update lists set archived = true where id = $1', [lists[1]]);
  await as('lapse', 'update lists set archived = false where id = $1', [a]);
  assert.equal((await as('lapse', 'select visibility from lists where id = $1', [a]))[0].visibility, 'private');
  await fails(as('lapse', `insert into lists(name, visibility) values ('New','private')`), /plus/);
  await as('lapse', `update lists set visibility = 'public' where id = $1`, [a]);
  await fails(as('lapse', `update lists set visibility = 'private' where id = $1`, [a]), /plus/);
});

test('push: tokens follow the signed-in user, are private, and validate', async () => {
  const tok = 'ExponentPushToken[abc123]';
  U.ana = '88888888-8888-8888-8888-888888888888';
  await db.query('insert into auth.users(id) values ($1)', [U.ana]);
  await as('nicole', 'select register_push_token($1, $2)', [tok, 'ios']);
  assert.equal((await as('nicole', 'select * from push_tokens')).length, 1);
  assert.equal((await as('ana', 'select * from push_tokens')).length, 0);                    // not visible to others
  await fails(as('ana', 'insert into push_tokens(token,user_id,platform) values ($1,$2,$3)', ['ExponentPushToken[x]', U.ana, 'ios']), /permission denied/);
  await fails(as('nicole', 'select register_push_token($1, $2)', ['not-a-token', 'ios']), /invalid token/);
  await fails(as('anon', 'select register_push_token($1, $2)', [tok, 'ios']), /permission denied/);
  await as('ana', 'select register_push_token($1, $2)', [tok, 'ios']);                       // phone changes hands
  assert.equal((await as('nicole', 'select * from push_tokens')).length, 0);
  assert.equal((await as('ana', 'select * from push_tokens')).length, 1);
  await as('nicole', 'select unregister_push_token($1)', [tok]);                             // cannot remove someone else's
  assert.equal((await as('ana', 'select * from push_tokens')).length, 1);
  await as('ana', 'select unregister_push_token($1)', [tok]);
  assert.equal((await as('ana', 'select * from push_tokens')).length, 0);
});

test('push: a purchase queues one generic notification for the owner; retries and no-ops queue none', async () => {
  await db.query('delete from notifications');
  const l = await mkList('nicole', 'Birthday');
  const [a, b] = [await mkItem('nicole', l, 'Secret Gift'), await mkItem('nicole', l, 'Other')];
  await as('nicole', `update addresses set line1='1 Main', postal='78701' where owner_id = auth.uid()`);
  const tok = (await as('nicole', 'select create_share($1) t', [l]))[0].t;
  const f = (p: string[], d: string[], k: string) => as('anon', 'select fulfil_share($1,null,$2,$3,$4) r', [tok, p, d, k]);
  await f([a], [b], 'key-11111111');
  await f([a], [b], 'key-11111111');                       // retry: same result, no second notification
  await f([a], [], 'key-22222222');                        // already taken: nothing changed, no notification
  const n = (await db.query<any>('select * from notifications')).rows;
  assert.equal(n.length, 1);
  assert.equal(n[0].user_id, U.nicole);
  assert.equal(n[0].body, 'Birthday: 1 bought, 1 not bought');
  assert.ok(!JSON.stringify(n[0]).includes('Secret Gift'));  // never leaks item names
  assert.deepEqual([n[0].data.type, n[0].data.listId], ['fulfilment', l]);
  await fails(as('nicole', 'select * from notifications'), /permission denied/);
  await fails(as('anon', 'select * from notifications'), /permission denied/);
  await db.query('delete from lists');
});

test('push: claim_notifications is service-only and hands each row out once', async () => {
  await db.query('delete from notifications');
  await db.query(`insert into notifications(user_id,title,body) values ($1,'t','b1'), ($1,'t','b2'), ($1,'t','b3')`, [U.nicole]);
  const asRole = (role: string, sql: string, params: any[] = []) => db.transaction(async (tx) => { await tx.exec(`set local role ${role}`); return (await tx.query<any>(sql, params)).rows; });
  await assert.rejects(asRole('authenticated', 'select * from claim_notifications(10)'), /permission denied/);
  assert.equal((await asRole('service_role', 'select * from claim_notifications(2)')).length, 2);
  assert.equal((await asRole('service_role', 'select * from claim_notifications(10)')).length, 1);
  assert.equal((await asRole('service_role', 'select * from claim_notifications(10)')).length, 0);
});

// ---------------- public profiles ----------------
const prof = async (viewer: Who, handle: string) => (await as(viewer, 'select get_public_profile($1) p', [handle]))[0].p;

test('public profile: exact handle only, shows brands + public lists + wanted items, nothing private', async () => {
  const u = { dan: '99999999-9999-9999-9999-999999999991', eve: '99999999-9999-9999-9999-999999999992' };
  Object.assign(U, u);
  for (const id of Object.values(u)) await db.query('insert into auth.users(id) values ($1)', [id]);
  await as('dan', `update profiles set name = 'Dan', handle = 'dan.d' where id = auth.uid()`);
  await db.query('update profiles set is_plus = true where id = $1', [u.dan]);
  await as('dan', `insert into brand_follows(user_id, brand_id) values (auth.uid(), 'arcteryx'), (auth.uid(), 'nike')`);
  const pub = await mkList('dan', 'Birthday');
  const priv = (await as('dan', `insert into lists(name, visibility) values ('Registry','private') returning id`))[0].id;
  const [i1, i2, i3] = [await mkItem('dan', pub, 'Shoes'), await mkItem('dan', pub, 'Bought one'), await mkItem('dan', pub, 'Archived one')];
  await mkItem('dan', priv, 'Hidden thing');
  await as('dan', `update items set status = 'purchased' where id = $1`, [i2]);
  await as('dan', `update items set archived = true where id = $1`, [i3]);

  for (const viewer of ['anon', 'eve']) {
    const p = await prof(viewer, '@Dan.D ');                               // case, @ and spaces are forgiven
    assert.deepEqual([p.name, p.handle, p.brands], ['Dan', 'dan.d', ['arcteryx', 'nike']]);
    assert.deepEqual(p.lists.map((l: any) => l.name), ['Birthday']);       // private list absent
    assert.deepEqual(p.lists[0].items.map((i: any) => i.title), ['Shoes']); // purchased + archived absent
    const json = JSON.stringify(p);
    for (const leak of ['is_plus', 'access_code', 'address', 'Hidden thing', 'Registry']) assert.ok(!json.includes(leak), leak);
  }
  assert.equal(await prof('anon', 'nobody'), null);
  assert.equal(await prof('anon', 'da'), null);                            // no prefix / fuzzy matching
  // strangers cannot read the profile rows or follows directly, and nobody sees Plus status
  assert.equal((await as('eve', 'select id from profiles')).length, 1);     // only their own row
  await fails(as('eve', 'select is_plus from profiles'), /permission denied/);
  assert.equal((await as('eve', 'select * from brand_follows')).length, 0);
  await fails(as('anon', 'select * from brand_follows'), /permission denied/);
  assert.equal((await as('dan', 'select my_profile() p'))[0].p.is_plus, true);
  assert.equal((await as('eve', 'select my_profile() p'))[0].p.is_plus, false);
  void i1;
});

test('public profile: hiding it removes lists and brands for everyone but the owner still reads their own', async () => {
  await as('dan', 'update profiles set profile_public = false where id = auth.uid()');
  assert.equal(await prof('anon', 'dan.d'), null);
  assert.equal(await prof('eve', 'dan.d'), null);
  assert.equal((await as('dan', 'select my_profile() p'))[0].p.profile_public, false);
  assert.equal((await as('eve', 'update profiles set profile_public = false where id = $1 returning id', [U.dan])).length, 0); // cannot touch others' rows
  await as('dan', 'update profiles set profile_public = true where id = auth.uid()');
  assert.ok(await prof('anon', 'dan.d'));
});

test('handles: unique, reserved words rejected, availability check', async () => {
  await fails(as('eve', `update profiles set handle = 'dan.d' where id = auth.uid()`), /duplicate|unique/);
  await fails(as('eve', `update profiles set handle = 'admin' where id = auth.uid()`), /handle_not_reserved|check/);
  await fails(as('eve', `update profiles set handle = 'a' where id = auth.uid()`), /check/);
  assert.equal((await as('eve', `select handle_available('dan.d') a`))[0].a, false);
  assert.equal((await as('eve', `select handle_available('eve_e') a`))[0].a, true);
  assert.equal((await as('eve', `select handle_available('admin') a`))[0].a, false);
  assert.equal((await as('dan', `select handle_available('dan.d') a`))[0].a, true);     // your own is fine
  await fails(as('anon', `select handle_available('eve_e') a`), /permission denied/);   // not for anonymous callers
});

test('block hides both ways; report is recorded, bounded and private', async () => {
  await as('eve', `update profiles set name = 'Eve', handle = 'eve_e' where id = auth.uid()`);
  await as('eve', `select block_user('@dan.d')`);
  assert.equal(await prof('eve', 'dan.d'), null);          // blocker no longer sees them
  assert.equal(await prof('dan', 'eve_e'), null);          // and they no longer see the blocker
  assert.ok(await prof('anon', 'dan.d'));                  // everyone else still can
  assert.deepEqual((await as('eve', 'select * from my_blocks()')).map((r) => r.handle), ['dan.d']);
  assert.equal((await as('dan', 'select * from blocks')).length, 0);
  await as('eve', `select unblock_user('dan.d')`);
  assert.ok(await prof('eve', 'dan.d'));

  await as('eve', `select report_user('dan.d', 'spam')`);
  await as('eve', `select report_user('eve_e', 'myself')`);  // self-report ignored
  const rows = (await db.query<any>('select * from reports')).rows;
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].reporter, rows[0].target, rows[0].reason], [U.eve, U.dan, 'spam']);
  await fails(as('eve', 'select * from reports'), /permission denied/);
  await fails(as('anon', `select report_user('dan.d','x')`), /permission denied/);
  for (let i = 0; i < 19; i++) await as('eve', `select report_user('dan.d', 'again')`);
  await fails(as('eve', `select report_user('dan.d', 'again')`), /too many reports/);
});

test('item links must be http(s)', async () => {
  const l = await mkList('dan', 'Links');
  await fails(as('dan', `insert into items(list_id,title,url) values ($1,'x','javascript:alert(1)')`, [l]), /items_url_http|check/);
  await fails(as('dan', `insert into items(list_id,title,image_url) values ($1,'x','file:///etc/passwd')`, [l]), /items_image_http|check/);
  await as('dan', `insert into items(list_id,title,url,image_url) values ($1,'ok','https://a.com/p','http://a.com/i.jpg')`, [l]);
});

test('link preview quota: per user, per hour, service role only', async () => {
  const asRole = (role: string, sql: string, params: any[] = []) => db.transaction(async (tx) => { await tx.exec(`set local role ${role}`); return (await tx.query<any>(sql, params)).rows; });
  await assert.rejects(asRole('authenticated', 'select consume_preview_quota($1, 3)', [U.dan]), /permission denied/);
  await assert.rejects(asRole('anon', 'select consume_preview_quota($1, 3)', [U.dan]), /permission denied/);
  const hit = async (u: string) => (await asRole('service_role', 'select consume_preview_quota($1, 3) ok', [u]))[0].ok;
  assert.deepEqual([await hit(U.dan), await hit(U.dan), await hit(U.dan), await hit(U.dan)], [true, true, true, false]);
  assert.equal(await hit(U.eve), true);                                                   // other users unaffected
  await db.query(`update link_preview_hits set at = now() - interval '2 hours' where user_id = $1`, [U.dan]);
  assert.equal(await hit(U.dan), true);                                                   // window slides
});

// ---------------- moderation ----------------
Object.assign(U, { modx: '99999999-9999-9999-9999-999999999993' });
await db.query('insert into auth.users(id) values ($1)', [U.modx]);

test('moderation: only listed moderators can read the queue or act; no one can self-promote', async () => {
  for (const who of ['dan', 'eve', 'anon']) {
    await fails(as(who, `select mod_list_reports()`), /not a moderator|permission denied/);
    await fails(as(who, `select mod_set_suspended($1, true)`, [U.eve]), /not a moderator|permission denied/);
  }
  await fails(as('eve', `insert into moderators(user_id) values (auth.uid())`), /permission denied/);
  await fails(as('eve', `select * from moderators`), /permission denied/);
  await fails(as('eve', `update profiles set suspended_at = null where id = auth.uid()`), /permission denied/);
  assert.equal((await as('modx', `select is_moderator() m`))[0].m, false);
  await db.query('insert into moderators(user_id) values ($1)', [U.modx]);
  assert.equal((await as('modx', `select is_moderator() m`))[0].m, true);
});

test('moderation: queue shows the reported public content, oldest first, never private lists or addresses', async () => {
  const q = (await as('modx', `select mod_list_reports('open', 100) q`))[0].q;
  assert.ok(q.length >= 1);
  const first = q[0];
  assert.equal(first.target.handle, 'dan.d');
  assert.equal(first.reporter, 'eve_e');
  assert.ok(first.target.reportsOpen >= 1);
  assert.deepEqual(first.target.lists.map((l: any) => l.name).sort(), ['Birthday', 'Links']);
  const json = JSON.stringify(q);
  for (const leak of ['Hidden thing', 'Registry', 'access_code', 'line1']) assert.ok(!json.includes(leak), leak);
  const times = q.map((r: any) => r.createdAt); assert.deepEqual(times, [...times].sort());
});

test('moderation: dismiss and action close one report each, once, with an audit trail', async () => {
  const q = (await as('modx', `select mod_list_reports('open', 100) q`))[0].q;
  await as('modx', `select mod_resolve_report($1, 'dismissed', 'not a violation')`, [q[0].id]);
  await as('modx', `select mod_resolve_report($1, 'actioned', 'warned user')`, [q[1].id]);
  await fails(as('modx', `select mod_resolve_report($1, 'dismissed')`, [q[0].id]), /report not open/);
  await fails(as('modx', `select mod_resolve_report($1, 'banana')`, [q[2].id]), /bad outcome/);
  const done = (await as('modx', `select mod_list_reports('dismissed', 10) q`))[0].q;
  assert.deepEqual([done.length, done[0].note], [1, 'not a violation']);
  const log = (await db.query<any>('select action, note, moderator from mod_actions order by id')).rows;
  assert.deepEqual(log.map((l) => l.action), ['dismiss', 'action']);
  assert.equal(log[0].moderator, U.modx);
});

test('moderation: suspending hides the profile for everyone, closes open reports, and sticks until restored', async () => {
  assert.ok(await prof('anon', 'dan.d'));
  await fails(as('modx', `select mod_set_suspended($1, true)`, [U.modx]), /cannot moderate yourself/);
  await as('modx', `select mod_set_suspended($1, true, 'harassment')`, [U.dan]);
  assert.equal(await prof('anon', 'dan.d'), null);
  assert.equal(await prof('eve', 'dan.d'), null);
  assert.equal((await db.query<any>(`select count(*)::int n from reports where target = $1 and status = 'open'`, [U.dan])).rows[0].n, 0);
  // the owner cannot turn it back on
  await as('dan', `update profiles set profile_public = true where id = auth.uid()`);
  assert.equal(await prof('anon', 'dan.d'), null);
  // restore lifts the suspension but does not republish on its own
  await as('modx', `select mod_set_suspended($1, false, 'appeal upheld')`, [U.dan]);
  assert.equal(await prof('anon', 'dan.d'), null);
  await as('dan', `update profiles set profile_public = true where id = auth.uid()`);
  assert.ok(await prof('anon', 'dan.d'));
  assert.deepEqual((await db.query<any>('select action from mod_actions order by id')).rows.map((r) => r.action).slice(-2), ['suspend', 'restore']);
});

test('apple tokens: invisible to every client, writable by the server, gone with the account', async () => {
  const asRole = (role: string, sql: string, params: any[] = []) => db.transaction(async (tx) => { await tx.exec(`set local role ${role}`); return (await tx.query<any>(sql, params)).rows; });
  const victim = '99999999-9999-9999-9999-999999999994';
  await db.query('insert into auth.users(id) values ($1)', [victim]);
  await asRole('service_role', `insert into apple_tokens(user_id, refresh_token) values ($1, 'r-secret')`, [victim]);
  assert.equal((await asRole('service_role', 'select refresh_token from apple_tokens'))[0].refresh_token, 'r-secret');
  for (const role of ['authenticated', 'anon']) {
    await assert.rejects(asRole(role, 'select * from apple_tokens'), /permission denied/);
    await assert.rejects(asRole(role, `insert into apple_tokens(user_id, refresh_token) values ($1, 'x')`, [victim]), /permission denied/);
    await assert.rejects(asRole(role, 'delete from apple_tokens'), /permission denied/);
  }
  await db.query('delete from auth.users where id = $1', [victim]);
  assert.equal((await db.query<any>('select count(*)::int n from apple_tokens')).rows[0].n, 0);
});

// ---------------- friends & family, photos, groups ----------------
let seq = 0;
async function mkUser(name: string, handle: string | null = name + '.x') {
  const id = `88888888-8888-8888-8888-${String(++seq).padStart(12, '0')}`;
  U[name] = id;
  await db.query('insert into auth.users(id) values ($1)', [id]);
  await as(name, `update profiles set name = $1, handle = $2 where id = auth.uid()`, [name[0].toUpperCase() + name.slice(1), handle]);
  return id;
}
const rpcAs = async (who: Who, fn: string, ...args: any[]) => (await as(who, `select ${fn}(${args.map((_, i) => '$' + (i + 1)).join(',')}) r`, args))[0].r;
const jpeg = (n = 300) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n, 7)]).toString('base64');

test('connections: request, accept, auto-accept the reverse, decline, and block ends it', async () => {
  await mkUser('ana'); await mkUser('ben'); await mkUser('cal'); await mkUser('dee');
  const noHandle = await mkUser('zed', null);
  void noHandle;
  await fails(rpcAs('zed', 'request_connection', 'ana.x'), /set a handle first/);
  assert.equal(await rpcAs('ana', 'request_connection', '@Ben.X'), 'sent');
  assert.equal(await rpcAs('ana', 'request_connection', 'ben.x'), 'sent');                    // asking twice is harmless
  await fails(rpcAs('ana', 'request_connection', 'nobody.x'), /no such user/);
  await fails(rpcAs('ana', 'request_connection', 'ana.x'), /no such user/);
  let ben = await rpcAs('ben', 'my_connections'), ana = await rpcAs('ana', 'my_connections');
  assert.deepEqual([ben.incoming.map((x: any) => x.handle), ana.outgoing.map((x: any) => x.handle), ana.friends.length], [['ana.x'], ['ben.x'], 0]);
  await fails(as('ana', 'select * from connections'), /permission denied/);
  await fails(rpcAs('ana', 'respond_connection', U.ben, true), /no such request/);            // only the person asked can accept
  await as('ben', 'select respond_connection($1, true)', [U.ana]);
  ben = await rpcAs('ben', 'my_connections'); ana = await rpcAs('ana', 'my_connections');
  assert.deepEqual([ben.friends.map((x: any) => x.handle), ana.friends.map((x: any) => x.handle)], [['ana.x'], ['ben.x']]);
  assert.equal(await rpcAs('cal', 'request_connection', 'ben.x'), 'sent');
  assert.equal(await rpcAs('ben', 'request_connection', 'cal.x'), 'connected');               // they already asked: asking back accepts
  assert.equal(await rpcAs('dee', 'request_connection', 'ana.x'), 'sent');
  await as('ana', 'select respond_connection($1, false)', [U.dee]);
  assert.equal((await rpcAs('dee', 'my_connections')).outgoing.length, 0);
  await as('ana', `select block_user('ben.x')`);                                              // blocking ends the connection
  assert.equal((await rpcAs('ana', 'my_connections')).friends.length, 0);
  await fails(rpcAs('ana', 'request_connection', 'ben.x'), /no such user/);
  await fails(rpcAs('ben', 'request_connection', 'ana.x'), /no such user/);                   // blocked reads the same as unknown
  await as('ana', `select unblock_user('ben.x')`);
  assert.equal(await rpcAs('ana', 'request_connection', 'cal.x'), 'sent');
  await as('cal', 'select respond_connection($1, true)', [U.ana]);
});

test('profile photos: private by default, visible to friends, public only if the owner opts in, hidden when suspended', async () => {
  const photo = async (who: Who, ...ids: string[]) => (await as(who, 'select * from get_avatars($1::uuid[])', [ids])).length;
  await fails(rpcAs('ana', 'set_avatar', 'not base64 !!'), /valid photo|JPEG/);
  await fails(rpcAs('ana', 'set_avatar', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(300)]).toString('base64')), /JPEG/);
  await fails(rpcAs('ana', 'set_avatar', 'A'.repeat(180000)), /too large/);
  await fails(rpcAs('ana', 'set_avatar', jpeg(130000)), /too large|check/);
  await as('ana', 'select set_avatar($1)', [jpeg()]);
  assert.equal(await photo('ana', U.ana), 1);                                                  // yours
  assert.equal(await photo('cal', U.ana), 1);                                                  // a friend
  assert.equal(await photo('dee', U.ana), 0);                                                  // a stranger
  assert.equal(await photo('anon', U.ana), 0);
  assert.equal((await as('cal', 'select * from get_avatars($1::uuid[])', [[U.ana]]))[0].uri.startsWith('data:image/jpeg;base64,'), true);
  assert.equal((await prof('anon', 'ana.x')).avatar, null);                                    // not on the public profile by default
  await as('ana', 'update profiles set avatar_public = true where id = auth.uid()');
  assert.equal(await photo('anon', U.ana), 1);
  assert.ok((await prof('anon', 'ana.x')).avatar);
  await as('ana', 'update profiles set profile_public = false where id = auth.uid()');         // hiding the profile hides the photo too
  assert.equal(await photo('anon', U.ana), 0);
  assert.equal(await photo('cal', U.ana), 1);
  await as('ana', 'update profiles set profile_public = true where id = auth.uid()');
  assert.equal((await rpcAs('ana', 'my_profile')).has_avatar, true);
  await fails(rpcAs('cal', 'mod_avatar', U.ana), /not a moderator/);
  assert.ok((await rpcAs('modx', 'mod_avatar', U.ana)).startsWith('data:image/jpeg'));
  await as('modx', `select mod_set_suspended($1, true, 'test')`, [U.ana]);
  assert.equal(await photo('cal', U.ana), 0);                                                  // suspended: nobody sees it...
  assert.equal(await photo('ana', U.ana), 1);                                                  // ...except the owner
  await as('modx', `select mod_set_suspended($1, false)`, [U.ana]);
  await as('modx', `select mod_remove_avatar($1, 'not allowed')`, [U.ana]);
  assert.equal(await photo('ana', U.ana), 0);
  assert.equal((await rpcAs('ana', 'my_profile')).avatar_public, false);                       // and the opt-in is reset
  await as('ana', 'select set_avatar($1)', [jpeg()]); await as('ana', 'select clear_avatar()');
  assert.equal(await photo('ana', U.ana), 0);
});

const gget = (who: Who, id: string) => rpcAs(who, 'get_group', id);
const newGroup = (who: Who, kind: string, name = 'G') => rpcAs(who, 'create_group', name, kind) as Promise<string>;
const invite = (who: Who, g: string) => rpcAs(who, 'create_group_invite', g) as Promise<string>;
const addItem = (who: Who, g: string, title: string, price: number | null = null, forUser: string | null = null) =>
  as(who, `select add_group_item($1,$2,'Shop','https://a.com/x',null,$3,'USD','',$4) r`, [g, title, price, forUser]).then((r) => r[0].r as string);

test('groups: only members can see or change anything; invites preview without leaking', async () => {
  for (const n of ['org', 'mia', 'noa', 'out']) await mkUser(n);
  const g = await newGroup('org', 'family', 'The Lees');
  const t = await invite('org', g);
  const pre = (await as('anon', 'select preview_group_invite($1) p', [t]))[0].p;
  assert.deepEqual(pre, { groupName: 'The Lees', kind: 'family', ownerName: 'Org', memberCount: 1, full: false });
  assert.equal((await as('anon', 'select preview_group_invite($1) p', ['nope']))[0].p, null);
  await fails(as('anon', 'select join_group($1)', [t]), /permission denied/);
  await fails(rpcAs('out', 'join_group', 'nope'), /not valid/);
  await fails(gget('out', g), /no such group/);
  await fails(as('out', 'select * from groups'), /permission denied/);
  await fails(as('out', 'select * from group_items'), /permission denied/);
  await fails(addItem('out', g, 'x'), /no such group/);
  await fails(rpcAs('mia', 'create_group_invite', g), /no such group/);                       // not even a member yet
  await as('mia', 'select join_group($1)', [t]); await as('noa', 'select join_group($1)', [t]);
  await as('mia', 'select join_group($1)', [t]);                                              // joining twice is harmless
  assert.equal((await gget('mia', g)).members.length, 3);
  await fails(rpcAs('mia', 'create_group_invite', g), /only the organiser/);
  await as('org', 'select revoke_group_invites($1)', [g]);
  await fails(rpcAs('out', 'join_group', t), /not valid/);
  assert.equal((await rpcAs('mia', 'my_groups')).length, 1);
  assert.equal((await rpcAs('out', 'my_groups')).length, 0);
});

test('family list: each person adds their own wishes; the person a gift is for never learns it was bought', async () => {
  const g = (await rpcAs('org', 'my_groups'))[0].id;
  const lego = await addItem('mia', g, 'Lego', 40);
  const book = await addItem('org', g, 'Book', 15, U.noa);                                    // the organiser (a parent) may add for others
  await fails(addItem('mia', g, 'Sneaked', 5, U.noa), /only add your own/);
  await as('noa', 'select set_group_item_bought($1, true, 12)', [lego]);
  const seen = (who: Who) => gget(who, g).then((x) => x.items.find((i: any) => i.id === lego));
  assert.deepEqual([(await seen('mia')).status, (await seen('mia')).purchasedBy, (await seen('mia')).paid], ['wanted', null, null]);   // mia is blind to it
  assert.deepEqual([(await seen('org')).status, (await seen('org')).purchasedBy, (await seen('org')).paid], ['purchased', U.noa, 12]);
  await fails(rpcAs('mia', 'set_group_item_bought', lego, true), /own wish/);
  await fails(as('org', 'select set_group_item_bought($1, true)', [lego]), /already bought/);
  await fails(as('org', 'select set_group_item_bought($1, false)', [book]).then(() => as('mia', 'select set_group_item_bought($1, true)', [book])).then(() => as('noa', 'select set_group_item_bought($1, true)', [book])), /own wish/);
  await as('noa', 'select set_group_item_bought($1, false)', [lego]);                         // the buyer can undo
  assert.equal((await gget('org', g)).items.find((i: any) => i.id === lego).status, 'wanted');
  await fails(as('mia', 'select remove_group_item($1)', [book]), /not allowed/);              // not yours, not the organiser's
  await as('mia', 'select remove_group_item($1)', [lego]);
  assert.equal((await gget('org', g)).items.length, 1);
});

test('roommates: shared list with an even cost split', async () => {
  const g = await newGroup('org', 'shared', 'Flat 4');
  const t = await invite('org', g);
  await as('mia', 'select join_group($1)', [t]); await as('noa', 'select join_group($1)', [t]);
  const soap = await addItem('mia', g, 'Soap', 12), wifi = await addItem('noa', g, 'Router', 78), lamp = await addItem('org', g, 'Lamp', 30);
  await as('mia', 'select set_group_item_bought($1, true, 30)', [soap]);                       // paid more than the shelf price: use what was paid
  await as('noa', 'select set_group_item_bought($1, true, 60)', [wifi]);
  const v = await gget('org', g);
  assert.equal(v.items.find((i: any) => i.id === lamp).wishFor, null);
  assert.deepEqual([v.split.total, v.split.perPerson], [90, 30]);
  const net = Object.fromEntries(v.split.balances.map((b: any) => [b.userId, b.net]));
  assert.deepEqual([net[U.org], net[U.mia], net[U.noa]], [-30, 0, 30]);                       // org owes 30; noa is owed 30
  assert.equal((await gget('mia', g)).items.find((i: any) => i.id === wifi).status, 'purchased'); // everyone sees purchases here
  assert.equal((await gget('mia', g)).split.total, 90);
  assert.equal((await gget('org', g)).hidePurchases, false);
  await as('org', 'select update_group($1, $2, null, null, true)', [g, 'Flat 4 (done)']);
  await fails(addItem('mia', g, 'More'), /archived/);
});

test('shower / registry: only the organiser adds, guests buy, no duplicates', async () => {
  const g = await newGroup('org', 'registry', 'Shower');
  const t = await invite('org', g);
  await as('mia', 'select join_group($1)', [t]); await as('noa', 'select join_group($1)', [t]);
  await fails(addItem('mia', g, 'Guest wish'), /only the organiser/);
  const pan = await addItem('org', g, 'Pan', 80);
  await as('mia', 'select set_group_item_bought($1, true)', [pan]);
  await fails(as('noa', 'select set_group_item_bought($1, true)', [pan]), /already bought/);
  assert.equal((await gget('noa', g)).items[0].purchasedBy, U.mia);
  assert.equal((await gget('org', g)).items[0].status, 'purchased');                           // the organiser sees what was bought
  assert.equal((await gget('mia', g)).items[0].paid, 80);                                      // paid defaults to the price
});

test('secret santa: a valid draw, and everyone only sees their own person', async () => {
  const g = await newGroup('org', 'secret_santa', 'Office');
  const t = await invite('org', g);
  await fails(rpcAs('org', 'draw_secret_santa', g), /at least 3/);
  await as('mia', 'select join_group($1)', [t]);
  await as('noa', 'select join_group($1)', [t]);
  const own: Record<string, string> = {};
  for (const w of ['org', 'mia', 'noa']) own[w] = await addItem(w, g, `${w} wish`, 20);
  assert.equal((await gget('mia', g)).items.length, 1);                                        // before the draw: only your own
  await fails(rpcAs('mia', 'draw_secret_santa', g), /only the organiser/);
  await as('org', 'select draw_secret_santa($1)', [g]);
  const gifts = Object.fromEntries(await Promise.all(['org', 'mia', 'noa'].map(async (w) => [w, (await gget(w, g)).santa.giftee.id])));
  assert.deepEqual(new Set(Object.values(gifts)), new Set([U.org, U.mia, U.noa]));            // each person is drawn exactly once
  for (const w of ['org', 'mia', 'noa']) assert.notEqual(gifts[w], U[w]);                       // nobody draws themselves
  const mia = await gget('mia', g);
  assert.deepEqual(mia.items.map((i: any) => i.wishFor).sort(), [U.mia, gifts.mia].sort());   // my wish + my person's wish, nobody else's
  const third = ['org', 'mia', 'noa'].find((w) => U[w] !== U.mia && U[w] !== gifts.mia)!;
  await fails(as('mia', 'select set_group_item_bought($1, true)', [own[third]]), /not your person/);
  const myPerson = ['org', 'mia', 'noa'].find((w) => U[w] === gifts.mia)!;
  await as('mia', 'select set_group_item_bought($1, true)', [own[myPerson]]);
  assert.equal((await gget(myPerson, g)).items.find((i: any) => i.wishFor === U[myPerson]).status, 'wanted');   // the receiver is not told
  assert.equal((await gget('mia', g)).items.find((i: any) => i.wishFor === gifts.mia).status, 'purchased');
  await mkUser('late');
  await fails(rpcAs('late', 'join_group', t), /already happened/);
  await as('noa', 'select leave_group($1)', [g]);                                              // someone leaves: the draw is void
  assert.deepEqual([(await gget('mia', g)).santa.drawn, (await gget('mia', g)).santa.giftee], [false, null]);
  await as('org', 'select add_group_member($1, $2)', [g, U.noa]).catch(() => {});
  assert.equal((await db.query<any>('select count(*)::int n from group_assignments where group_id = $1', [g])).rows[0].n, 0);
});

test('groups: blocks, connections, size cap, leaving and deleting', async () => {
  const g = await newGroup('org', 'family', 'Cap');
  const t = await invite('org', g);
  await as('mia', 'select join_group($1)', [t]);
  await as('out', `select block_user('mia.x')`);
  await fails(rpcAs('out', 'join_group', t), /cannot join/);                                   // can't join a group with someone you blocked
  await as('out', `select unblock_user('mia.x')`);
  await fails(rpcAs('org', 'add_group_member', g, U.out), /connected/);                         // direct adds need a connection
  await as('out', `select request_connection('org.x')`); await as('org', 'select respond_connection($1, true)', [U.out]);
  await as('org', 'select add_group_member($1, $2)', [g, U.out]);
  assert.equal((await gget('out', g)).members.length, 3);
  await fails(rpcAs('org', 'leave_group', g), /organiser cannot leave/);
  const wish = await addItem('out', g, 'Mine');
  await as('out', 'select leave_group($1)', [g]);
  assert.equal((await db.query<any>('select count(*)::int n from group_items where id = $1', [wish])).rows[0].n, 0);   // wishes leave with their owner
  // size cap: fill to 30
  const fill = [];
  for (let k = 0; k < 28; k++) { const id = `77777777-7777-7777-7777-${String(k).padStart(12, '0')}`; fill.push(id); await db.query('insert into auth.users(id) values ($1)', [id]); }
  for (const id of fill) await db.query(`insert into group_members(group_id, user_id) values ($1, $2)`, [g, id]);
  assert.equal((await gget('org', g)).members.length, 30);
  await fails(rpcAs('out', 'join_group', t), /full/);
  await fails(rpcAs('mia', 'delete_group', g), /only the organiser/);
  await as('org', 'select delete_group($1)', [g]);
  assert.equal((await db.query<any>('select count(*)::int n from group_members where group_id = $1', [g])).rows[0].n, 0);
  // deleting an account removes what it owns
  const g2 = await newGroup('mia', 'shared'); await addItem('mia', g2, 'x');
  await db.query('delete from auth.users where id = $1', [U.mia]);
  assert.equal((await db.query<any>('select count(*)::int n from groups where id = $1', [g2])).rows[0].n, 0);
});
