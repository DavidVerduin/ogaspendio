import http.server, json, pathlib, re, sys, threading, unittest, urllib.error

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import wiki


class FakeWiki:
    """Wiki de prueba con las mismas reglas que la real: una entrada por PR y rechazo de contenido sensible."""
    def __init__(self):
        self.pages, self.history, self.uploads, self.writes, self.fail = {}, {}, [], 0, None
        me = self

        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a): pass

            def reply(self, code, body):
                b = json.dumps(body).encode()
                self.send_response(code); self.send_header('content-length', str(len(b))); self.end_headers(); self.wfile.write(b)

            def handle_any(self):
                raw = self.rfile.read(int(self.headers.get('content-length') or 0)); p = self.path
                if self.headers['authorization'] != 'Bearer t': return self.reply(401, {})
                if me.fail and me.fail in p: return self.reply(500, {})
                m = re.match(r'/api/projects/ogaspendio/pages/([\w-]+)$', p)
                if m and self.command == 'GET': return self.reply(200, me.pages[m[1]]) if m[1] in me.pages else self.reply(404, {})
                if m: me.pages[m[1]] = json.loads(raw); me.writes += 1; return self.reply(200, {})
                if p.endswith('/history') and self.command == 'GET': return self.reply(200, list(me.history.values()))
                if p == '/api/history':
                    b = json.loads(raw)
                    if b['visibility'] == 'public' and '10.0.0.1' in b['summary']: return self.reply(422, {})
                    me.history[b['pr_url']] = b; return self.reply(200, {})
                if p == '/api/uploads': me.uploads.append((self.headers['content-type'], raw)); return self.reply(201, {'url': f'/uploads/{len(me.uploads)}'})
                return self.reply(200, {})
            do_GET = do_PUT = do_POST = handle_any
        self.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.client = wiki.Wiki(f'http://127.0.0.1:{self.server.server_port}', 't')

    def close(self): self.server.shutdown(); self.server.server_close()


class FakeGitHub:
    def __init__(self, prs): self.prs, self.asked = prs, []
    def merged(self): return self.prs
    def file(self, path, ref='main'): self.asked.append((path, ref)); return f'# Título de {path}\n'.encode()


def pr(n, summary='Un resumen suficientemente largo.', shots=''):
    return {'number': n, 'title': f'feat(x): cambio {n} (T{n:02})', 'url': f'https://github.com/x/pull/{n}', 'mergedAt': f'2026-12-{n:02}T10:00:00Z', 'mergeCommit': {'oid': f'sha{n}'},
            'body': f'Closes #1\r\n\r\n## Capturas\r\n{shots}\r\n## Resumen para la wiki\r\n{summary}\r\n\r\n## Otra\r\nno'}


class Publicar(unittest.TestCase):
    def setUp(self): self.w = FakeWiki(); self.addCleanup(self.w.close)
    def go(self, *prs): self.gh = FakeGitHub(list(prs)); return wiki.publish(self.gh, self.w.client, log=lambda *_: None)

    def test_publica_una_vez_y_en_orden(self):
        self.assertEqual(self.go(pr(3), pr(2)), 2)
        self.assertEqual([h['task'] for h in self.w.history.values()], ['T02', 'T03'])
        self.assertEqual(self.w.history['https://github.com/x/pull/2']['summary'], 'Un resumen suficientemente largo.')
        writes = self.w.writes
        self.assertEqual(self.go(pr(3), pr(2)), 0); self.assertEqual(self.w.writes, writes, 'sin cambios no reescribe páginas')
        self.assertEqual(self.go(pr(3), pr(2), pr(4)), 1); self.assertEqual(len(self.w.history), 3)

    def test_pagina_de_historial(self):
        self.go(pr(1), pr(2)); p = self.w.pages['historial-de-cambios']
        self.assertEqual(p['visibility'], 'public'); self.assertLess(p['body'].index('cambio 2'), p['body'].index('cambio 1')); self.assertIn('https://github.com/x/pull/1', p['body'])
        self.assertEqual(self.w.pages['plan']['visibility'], 'private'); self.assertEqual(self.w.pages['tecnica']['title'], 'Título de wiki/tecnica.md')

    def test_capturas_del_commit_fusionado(self):
        self.go(pr(5, shots='![a](wiki/capturas/a.png) y wiki/capturas/b.jpg, nunca ../../etc/x.png'))
        self.assertEqual([k for k, _ in self.w.uploads], ['image/png', 'image/jpeg']); self.assertIn(('wiki/capturas/a.png', 'sha5'), self.gh.asked)
        self.assertEqual(self.w.history['https://github.com/x/pull/5']['screenshots'], ['/uploads/1', '/uploads/2'])

    def test_sensible_queda_privado(self):
        self.go(pr(6, summary='Servidor en 10.0.0.1, resumen.')); self.assertEqual(self.w.history['https://github.com/x/pull/6']['visibility'], 'private')

    def test_si_falla_se_reintenta_en_la_siguiente(self):
        self.w.fail = '/api/history'
        with self.assertRaises(urllib.error.HTTPError): self.go(pr(7))
        self.w.fail = None; self.assertEqual(self.go(pr(7)), 1)


class Comprobar(unittest.TestCase):
    def test_resumen(self):
        self.assertIsNone(wiki.summary_error(pr(1)['body']))
        for bad in (None, '', '## Resumen para la wiki\n', '## Resumen para la wiki\n<!-- escribe aquí un resumen largo -->\n## x\nun texto largo de otro apartado', '## Resumen para la wiki\ncorto', '## Resumen para la wiki\nEl servidor está en 10.0.0.1 siempre'):
            self.assertIsNotNone(wiki.summary_error(bad), bad)

    def test_tarea(self): self.assertEqual((wiki.task('feat: x (T12)'), wiki.task('fix: y')), ('T12', ''))


if __name__ == '__main__': unittest.main()
