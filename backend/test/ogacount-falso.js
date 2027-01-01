/**
 * Un Ogacount de mentira para las pruebas: la parte de su API que usa Ogaspendio, en memoria.
 * `OGACOUNT_REAL` hace que las mismas pruebas del servidor corran contra uno de verdad: así se comprueba que este se le parece.
 */
import http from 'node:http';
import crypto from 'node:crypto';

export function fakeOgacount() {
  const users = new Map(), sessions = new Map(), groups = new Map(), state = { status: 0, calls: [] };
  const bad = (status, error) => { throw Object.assign(new Error(error), { status }); }, id = () => crypto.randomBytes(16).toString('base64url');
  const partsOf = (e, g) => { const l = e.items.flatMap((i) => i.shares), sum = l.reduce((a, s) => a + s.value, 0), own = e.items.reduce((a, i) => a + i.amount, 0) + e.extras.reduce((a, x) => a + (x.kind === 'discount' ? -x.amount : x.amount), 0), total = e.exchange ? Math.round((own * e.exchange.to) / e.exchange.from) : own, out = new Map(l.map((s) => [s.member, Math.floor((total * s.value) / sum)])); let rest = total - [...out.values()].reduce((a, v) => a + v, 0); for (const k of out.keys()) if (rest-- > 0) out.set(k, out.get(k) + 1); return out; };
  const login = (user) => { const t = id(); sessions.set(t, user); return { out: user.pub, cookie: `ogacount_session=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=100` }; };
  const ROUTES = [
    ['GET', /^\/health$/, () => ({ out: { status: 'ok', version: 'falso' } }), true],
    ['POST', /^\/accounts$/, ({ body }) => { const u = { pub: { id: id(), username: body.username, displayName: body.displayName, role: 'user', prefs: {} }, password: body.password }; users.set(body.username.toLowerCase(), u); return { status: 201, ...login(u) }; }, true],
    ['POST', /^\/session$/, ({ body }) => { const u = users.get(body.username.toLowerCase()); if (u?.password !== body.password) bad(401, 'Usuario o contraseña incorrectos'); return login(u); }, true],
    ['GET', /^\/session$/, ({ user }) => ({ out: { user: user?.pub ?? null, canRegister: true } }), true],
    ['DELETE', /^\/session$/, ({ token }) => { sessions.delete(token); return { out: { ok: true } }; }],
    ['GET', /^\/groups$/, ({ user }) => ({ out: { groups: [...groups.values()].filter((g) => g.who.has(user)).map((g) => ({ id: g.id, name: g.name, currency: g.currency, me: g.who.get(user), owner: true, archived: g.archived, people: g.members.length, balance: 0 })), deleted: [] } }), true],
    ['POST', /^\/groups$/, ({ body, user }) => { groups.set(body.id, { id: body.id, name: body.name, currency: body.currency ?? 'EUR', archived: false, seq: 0, createdAt: 1, members: body.members.map((m) => ({ weight: 1, ...m, active: true })), who: new Map([[user, body.me]]), expenses: new Map() }); return { status: 201, out: { id: body.id, me: body.me } }; }],
    ['GET', /^\/groups\/([\w-]+)\/me$/, ({ g, user }) => ({ out: { id: g.id, name: g.name, me: g.who.get(user), owner: true, members: g.members.map((m) => ({ id: m.id, name: m.name, taken: false })) } })],
    ['GET', /^\/groups\/([\w-]+)$/, ({ g, query }) => { if (query.has('since') && !/^\d{1,15}$/.test(query.get('since'))) bad(400, 'since: no válido'); const { who, expenses, ...group } = g; return { out: { group, expenses: [...expenses.values()].filter((e) => e.seq > Number(query.get('since') ?? -1)) } }; }],
    ['GET', /^\/groups\/([\w-]+)\/balances\/([\w-]+)$/, ({ g, params }) => ({ out: { member: params[1], balance: 0, lines: [...g.expenses.values()].filter((e) => !e.deleted).flatMap((e) => { const s = partsOf(e, g).get(params[1]), paid = e.payers.some((p) => p.member === params[1]); return s === undefined && !paid ? [] : [{ expense: e.id, credit: 0, share: (e.kind === 'income' ? -1 : 1) * (s ?? 0), net: 0, pending: 0 }]; }) } })],
    ['POST', /^\/groups\/([\w-]+)\/commands$/, ({ g, body }) => {
      const e = g.expenses.get(typeof body.expense === 'string' ? body.expense : body.expense?.id);
      if (body.type === 'group.edit') { const { members, ...rest } = body.changes; Object.assign(g, rest); for (const m of members ?? []) Object.assign(g.members.find((x) => x.id === m.id), m); }
      else if (body.type === 'expense.create') { if (e) bad(409, 'Ese gasto ya existe'); const items = body.expense.items.map((i) => ({ shares: g.members.filter((m) => m.active && m.weight).map((m) => ({ member: m.id, mode: 'weight', value: m.weight })), ...i })); g.expenses.set(body.expense.id, { kind: 'expense', note: '', extras: [], ...body.expense, items, deleted: false, seq: ++g.seq }); }
      else { if (!e) bad(404, 'Ese gasto no existe'); if (body.type === 'expense.edit') { const { items, ...rest } = body.changes; Object.assign(e, rest); for (const i of items ?? []) Object.assign(e.items.find((x) => x.id === i.id), i); } else e.deleted = body.type === 'expense.delete'; e.seq = ++g.seq; }
      return { out: { change: null, expense: null } };
    }],
  ];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'), path = url.pathname.replace(/^\/api\/v1/, ''), chunks = []; for await (const c of req) chunks.push(c);
    const send = (status, out, cookie) => { res.writeHead(status, { 'content-type': 'application/json', ...(cookie ? { 'set-cookie': cookie } : {}) }); res.end(JSON.stringify(out)); };
    try {
      const token = /ogacount_session=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1], user = sessions.get(token), body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}; state.calls.push(`${req.method} ${path}`); if (state.status) bad(state.status, 'fallo de prueba');
      for (const [method, re, run, free] of ROUTES) { const m = method === req.method && re.exec(path); if (!m) continue; if (!user && !free) bad(401, 'Entra para seguir'); const g = path.startsWith('/groups/') ? groups.get(m[1]) : null; if (path.startsWith('/groups/') && !g?.who.has(user)) bad(401, 'Entra en el grupo'); const r = run({ body, user, token, g, params: m.slice(1), query: url.searchParams }); return send(r.status ?? 200, r.out, r.cookie); }
      bad(404, 'No existe');
    } catch (e) { send(e.status ?? 500, { error: e.message }); }
  });
  return { server, state, sessions };
}
if (process.argv[1] === import.meta.filename) fakeOgacount().server.listen(Number(process.env.PORT ?? 4701));
