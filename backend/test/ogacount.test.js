import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { linkOf, markOf } from '../../shared/src/ogacount.js';
import { totalOf } from '../src/ogacount.js';
import { fakeOgacount } from './ogacount-falso.js';
import { start } from './helpers.js';

const REAL = process.env.OGACOUNT_REAL, KEY = 'una-clave-larga-7', uid = (p) => `${p}${crypto.randomBytes(9).toString('hex')}`;
/** Ogacount con una persona y un grupo de tres. Con `OGACOUNT_REAL`, uno de verdad. */
async function setup(t, { currency = 'EUR', me = 'ana' } = {}) {
  const fake = REAL ? null : fakeOgacount(); let url = REAL;
  if (fake) { await new Promise((r) => fake.server.listen(0, '127.0.0.1', r)); url = `http://127.0.0.1:${fake.server.address().port}`; t.after(() => { fake.server.closeAllConnections(); fake.server.close(); }); }
  let cookie = '';
  const oga = async (method, path, body) => { const r = await fetch(`${url}/api/v1${path}`, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie; const out = await r.json(); assert.ok(r.ok, `${method} ${path}: ${JSON.stringify(out)}`); return out; };
  const username = uid('ana').slice(0, 20), group = uid('grupo-de-prueba-'), command = (c) => oga('POST', `/groups/${group}/commands`, { id: uid('orden-'), ...c });
  await oga('POST', '/accounts', { username, displayName: 'Ana', password: KEY }); await oga('POST', '/groups', { id: group, name: 'Piso', currency, me, members: [{ id: 'ana', name: 'Ana' }, { id: 'luis', name: 'Luis' }, { id: 'eva', name: 'Eva', weight: 2 }] });
  const s = await start(t, { OGACOUNT_URL: `${url}/` }), c = await s.user('oga'), base = `/api/ogacount/groups/${group}`, connect = (who = c) => who.post('/api/ogacount/session', { username, password: KEY });
  return { ...s, fake, c, oga, command, group, username, base, connect, all: async () => (await oga('GET', `/groups/${group}`)).expenses };
}
const ALL = ['ana', 'luis', 'eva'], item = (n, amount = 4000) => ({ movement: `mov-000${n}`, title: `Gasto ${n}`, date: '2026-12-30', amount });

test('se conecta con la cuenta de Ogacount y solo se guarda la llave de la sesión', async (t) => {
  const { c, db, username, connect, base, group, user, errors } = await setup(t); assert.deepEqual((await c.get('/api/ogacount')).body, { name: null }); assert.equal((await c.get('/api/ogacount/groups')).status, 409);
  const no = await c.post('/api/ogacount/session', { username, password: 'otra-clave-larga' }); assert.equal(no.status, 422); assert.match(no.body.error, /contraseña/i); assert.equal((await c.post('/api/ogacount/session', { username })).status, 400);
  const r = await connect(); assert.deepEqual(r.body, { name: 'Ana' }); assert.ok(!r.setCookie, 'la llave no llega al navegador'); assert.deepEqual((await c.get('/api/ogacount')).body, { name: 'Ana' }); const row = db.get('SELECT * FROM ogacount'); assert.ok(!JSON.stringify(row).includes(KEY));
  assert.deepEqual((await c.get('/api/ogacount/groups')).body.groups, [{ id: group, name: 'Piso', archived: false, ready: true }]); assert.deepEqual((await c.get(base)).body, { me: 'ana', name: 'Piso', archived: false, members: [{ id: 'ana', name: 'Ana', weight: 1 }, { id: 'luis', name: 'Luis', weight: 1 }, { id: 'eva', name: 'Eva', weight: 2 }] });
  const other = await user('otra'); assert.deepEqual((await other.get('/api/ogacount')).body, { name: null }); assert.equal((await other.get(base)).status, 409, 'cada persona, con su cuenta');
  assert.deepEqual((await c.delete('/api/ogacount/session')).body, { name: null }); assert.equal(db.get('SELECT COUNT(*) n FROM ogacount').n, 0); assert.equal((await c.get(base)).status, 409); assert.deepEqual(errors, []);
});

test('reparte uno o varios y devuelve mi parte; repetirlo no duplica', async (t) => {
  const { c, connect, base, all, command, group } = await setup(t), user = c.user.id; await connect(); const send = (items, members = ALL) => c.post(`${base}/expenses`, { items, members });
  const r = await send([item(1), item(2, 1001)]); assert.equal(r.status, 200, r.raw); assert.equal(r.body.error, null); const [a, b] = r.body.done; assert.deepEqual(a, { movement: 'mov-0001', expense: `${markOf(user, 'mov-0001')}0`, total: 4000, share: 1000 }); assert.ok([250, 251].includes(b.share)); assert.match(linkOf(group, a.expense), /^[\w-]+\/[\w-]+$/);
  const [e] = await all(); assert.equal(e.title, 'Gasto 1'); assert.equal(e.date, '2026-12-30'); assert.deepEqual(e.payers.map((p) => p.member), ['ana']); assert.equal(totalOf(e), 4000);
  assert.deepEqual((await send([item(1)])).body.done, [a]); assert.equal((await all()).length, 2); const twice = await Promise.all([send([item(3)]), send([item(3)])]); assert.deepEqual(twice[0].body, twice[1].body, 'dos envíos a la vez'); assert.equal((await all()).length, 3);
  assert.equal((await send([item(4)], ['ana', 'luis'])).body.done[0].share, 2000); assert.ok([1333, 1334].includes((await send([item(5)], ['ana', 'eva'])).body.done[0].share));
  assert.deepEqual((await c.post(`${base}/remove`, { expenses: [a.expense, 'no-existe'] })).body, { done: [a.expense, 'no-existe'], error: null }); assert.equal((await all()).find((x) => x.id === a.expense).deleted, true); assert.equal((await c.post(`${base}/remove`, { expenses: [a.expense] })).body.error, null, 'borrarlo dos veces no es un error');
  const again = (await send([item(1, 8000)])).body.done[0]; assert.equal(again.expense, `${markOf(user, 'mov-0001')}1`); assert.equal(again.share, 2000);
  const edited = (await all()).find((x) => x.id === again.expense); await command({ type: 'expense.edit', expense: again.expense, changes: { items: [{ id: edited.items[0].id, amount: 4400 }] } }); const now = (await send([item(1, 8000)])).body.done[0]; assert.deepEqual([now.total, now.share], [4400, 1100], 'manda lo que diga Ogacount');
});

test('lo que no se puede repartir se explica y no deja nada a medias', async (t) => {
  const { c, connect, base, all, command } = await setup(t); await connect(); const send = (items, members = ALL) => c.post(`${base}/expenses`, { items, members });
  for (const [items, members] of [[[], ALL], [null, ALL], [Array.from({ length: 101 }, (_, i) => item(i)), ALL], [[{ ...item(1), movement: 'a b' }], ALL], [[{ ...item(1), date: 'ayer' }], ALL], [[{ ...item(1), amount: 0 }], ALL], [[{ ...item(1), amount: 1.5 }], ALL], [[{ ...item(1), title: ' ' }], ALL], [[null], ALL], [[item(1)], null], [[item(1)], []], [[item(1)], ['ana']], [[item(1)], ['ana', 'ana']], [[item(1)], ['ana', 'nadie']], [[item(1)], 'todos']]) assert.equal((await send(items, members)).status, 400, JSON.stringify([items?.[0], members]));
  assert.equal((await send([item(1)], ['luis', 'eva'])).status, 422); assert.equal((await c.get('/api/ogacount/groups/corto')).status, 400); assert.equal((await c.get(`/api/ogacount/groups/${'x'.repeat(24)}`)).status, 403); assert.equal((await c.get('/api/ogacount')).body.name, 'Ana', 'no estar en un grupo no desconecta'); for (const expenses of [[], ['a/b'], 'x']) assert.equal((await c.post(`${base}/remove`, { expenses })).status, 400); assert.deepEqual(await all(), []);
  await command({ type: 'group.edit', changes: { members: [{ id: 'eva', active: false }, { id: 'luis', weight: 0 }] } }); assert.equal((await send([item(1)])).status, 400, 'quien ya no está en el grupo no reparte'); assert.equal((await send([item(1)], ['ana', 'luis'])).body.done[0].share, 2000, 'quien tiene coeficiente cero, si se le elige, cuenta como uno');
});

test('lista los gastos del grupo con mi parte, sin los pagos entre personas', async (t) => {
  const { c, connect, base, command } = await setup(t); await connect(); const make = (id, x) => command({ type: 'expense.create', expense: { id, title: id, date: '2026-12-29', payers: [{ member: 'luis', amount: null }], items: [{ id: `${id}-1`, name: '', amount: 4000, shares: ALL.map((member) => ({ member, mode: 'weight', value: member === 'eva' ? 2 : 1 })) }], ...x } }), only = (member, amount = 4000) => [{ id: 'l1', name: '', amount, shares: [{ member, mode: 'weight', value: 1 }] }];
  await make('cena'); await make('devolucion', { kind: 'income' }); await make('pago', { kind: 'transfer', items: only('ana') }); await make('ajeno', { items: only('eva') }); await make('borrado'); await command({ type: 'expense.delete', expense: 'borrado' }); await make('taxi', { extras: [{ id: 'x1', kind: 'tip', amount: 400, shares: null }, { id: 'x2', kind: 'discount', amount: 800, shares: null }] });
  const r = await c.get(`${base}/expenses`); assert.equal(r.status, 200, r.raw); const by = Object.fromEntries(r.body.expenses.map(({ id, ...x }) => [id, x])), want = { title: '', kind: 'expense', date: '2026-12-29', deleted: false, total: 4000, share: 1000 }; assert.deepEqual(Object.keys(by).sort(), ['ajeno', 'borrado', 'cena', 'devolucion', 'taxi']);
  assert.deepEqual(by.cena, { ...want, title: 'cena' }); assert.deepEqual(by.devolucion, { ...want, title: 'devolucion', kind: 'income' }); assert.deepEqual(by.ajeno, { ...want, title: 'ajeno', share: 0 }); assert.deepEqual(by.borrado, { ...want, title: 'borrado', deleted: true, share: 0 }); assert.deepEqual([by.taxi.total, by.taxi.share], [3600, 900]);
  await make('ramen', { exchange: { currency: 'JPY', from: 17_211, to: 10_000 } }); const ramen = (await c.get(`${base}/expenses`)).body.expenses.find((e) => e.id === 'ramen'); assert.equal(ramen.total, 2324, '4000 yenes, en euros'); assert.equal(ramen.share, 581);
});

test('el total en otra moneda se redondea como en Ogacount, sin perder precisión', () => {
  const total = (amount, exchange, extras = []) => totalOf({ items: [{ amount }], extras, exchange }); assert.equal(total(4000, undefined), 4000); assert.equal(total(4000, null), 4000); assert.equal(total(1, { from: 2, to: 1 }), 1); assert.equal(total(1, { from: 3, to: 1 }), 0);
  assert.equal(total(5000, { from: 17_211, to: 10_000 }, [{ kind: 'tip', amount: 500 }, { kind: 'discount', amount: 100 }]), 3138); assert.equal(total(999_999_999, { from: 900_000_000_000_001, to: 900_000_000_000_001 }), 999_999_999);
});

test('un grupo en otra moneda no se ofrece', async (t) => { const { c, connect, base } = await setup(t, { currency: 'USD' }); await connect(); assert.equal((await c.get('/api/ogacount/groups')).body.groups[0].ready, false); assert.equal((await c.get(base)).status, 422); });

test('si la sesión de allí caduca, se pide conectar otra vez sin cerrar la de aquí', async (t) => {
  const { c, db, connect, base } = await setup(t); await connect(); const { token } = db.get('SELECT token FROM ogacount'); db.run('UPDATE ogacount SET token=?', `${token.slice(0, -3)}AAA`);
  const { name, created_at } = db.get('SELECT * FROM ogacount'); assert.equal((await c.get('/api/ogacount/groups')).status, 409, 'aunque allí la lista llegue vacía, sin error'); db.run('INSERT INTO ogacount VALUES (?,?,?,?)', c.user.id, `${token.slice(0, -3)}AAA`, name, created_at);
  const r = await c.get(base); assert.equal(r.status, 409); assert.match(r.body.error, /caducado/); assert.deepEqual((await c.get('/api/ogacount')).body, { name: null }); assert.equal((await c.get('/api/auth/session')).body.user.username, 'oga');
});

test('si Ogacount falla o no está, se dice, y lo que ya se repartió no se pierde', { skip: Boolean(REAL) }, async (t) => {
  const { c, fake, connect, base, errors } = await setup(t); await connect(); fake.state.status = 500; const r = await c.get(base); assert.equal(r.status, 503); assert.match(r.body.error, /Ogacount/); fake.state.status = 429; assert.equal((await c.get(base)).status, 429); assert.equal((await connect()).status, 429); fake.state.status = 0;
  let n = 0; fake.server.prependListener('request', (q) => { if (q.url.endsWith('/commands') && ++n === 2) fake.state.status = 422; if (q.url.includes('/balances/')) fake.state.status = 0; }); const part = await c.post(`${base}/expenses`, { items: [item(1), item(2), item(3)], members: ALL }); assert.deepEqual(part.body.done.map((x) => [x.movement, x.share]), [['mov-0001', 1000]]); assert.match(part.body.error, /fallo de prueba/);
  await new Promise((ok) => { fake.server.closeAllConnections(); fake.server.close(ok); }); assert.equal((await c.get(base)).status, 503); assert.deepEqual((await c.delete('/api/ogacount/session')).body, { name: null }, 'desconectar no depende de que conteste'); assert.deepEqual(errors, [], 'no es un error nuestro');
});
