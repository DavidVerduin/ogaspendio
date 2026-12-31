#!/usr/bin/env python3
"""Publica en la wiki las páginas del proyecto y una entrada por cada PR fusionado.

Uso: wiki.py               publica lo que falte (repetirlo no duplica nada)
     wiki.py --comprobar   comprueba que el PR ($PR_BODY) trae su resumen; lo usa el CI

GitHub no alcanza la wiki, que está en la red local: esto se ejecuta en el servidor con un temporizador
(`scripts/instalar-wiki.sh`). Lee siempre de `main` en GitHub, no de la copia de trabajo.
Entorno: WIKI_URL (def. http://localhost:4200), WIKI_API_TOKEN (def. se lee del contenedor `wiki`)."""
import json, os, re, subprocess, sys, urllib.error, urllib.request

REPO, SLUG = 'DavidVerduin/ogaspendio', 'ogaspendio'
PAGES = [('explicacion', 'wiki/explicacion.md', 'public'), ('instalar', 'wiki/instalar.md', 'public'), ('tecnica', 'wiki/tecnica.md', 'public'),
         ('plan', 'docs/plan.md', 'private'), ('progreso', 'docs/progreso.md', 'private')]


def section(body, name):
    """Texto de un apartado `## name`, sin los comentarios de la plantilla."""
    m = re.search(rf'^##[ \t]+{re.escape(name)}[^\n]*\n(.*?)(?=^##[ \t]|\Z)', (body or '').replace('\r', ''), re.S | re.M)
    return re.sub(r'<!--.*?-->', '', m[1], flags=re.S).strip() if m else ''


def summary_error(body):
    s = section(body, 'Resumen para la wiki')
    if len(s) < 20:
        return 'Falta «## Resumen para la wiki» en el PR, o es demasiado corto'
    if re.search(r'\b(?:\d{1,3}\.){3}\d{1,3}\b|/home/\w', s):
        return 'El resumen contiene una IP o una ruta del servidor: la wiki lo rechaza'
    return None


def task(title):
    m = re.search(r'\((T\d+)\)', title)
    return m[1] if m else ''


def shots(body):
    """Capturas citadas en el PR. Solo de la carpeta prevista."""
    return re.findall(r'wiki/capturas/[\w.-]+\.(?:png|jpg)', section(body, 'Capturas'))


def changelog(prs):
    out = ['# Historial de cambios', '', 'Un cambio por PR fusionado, del más reciente al más antiguo. Página generada: no la edites.', '']
    for p in sorted(prs, key=lambda p: p['mergedAt'], reverse=True):
        out += [f"## {p['title']}", '', f"{p['mergedAt'][:10]} · [PR n.º {p['number']}]({p['url']})", '', section(p['body'], 'Resumen para la wiki') or 'Sin resumen.', '']
    return '\n'.join(out)


class GitHub:
    def run(self, *a):
        return subprocess.run(['gh', *a], capture_output=True, check=True, timeout=60).stdout

    def merged(self):
        return json.loads(self.run('pr', 'list', '-R', REPO, '--state', 'merged', '--base', 'main', '--limit', '500', '--json', 'number,title,body,url,mergedAt,mergeCommit'))

    def file(self, path, ref='main'):
        return self.run('api', '-H', 'Accept: application/vnd.github.raw', f'repos/{REPO}/contents/{path}?ref={ref}')


class Wiki:
    def __init__(self, url, token):
        self.url, self.token = url.rstrip('/'), token

    def call(self, method, path, body=None, kind='application/json'):
        data = None if body is None else body if isinstance(body, bytes) else json.dumps(body).encode()
        r = urllib.request.Request(self.url + path, data, {'content-type': kind, 'authorization': f'Bearer {self.token}'}, method=method)
        with urllib.request.urlopen(r, timeout=20) as f:
            return json.load(f)


def publish(gh, wiki, log=print):
    """Devuelve cuántas entradas nuevas ha publicado."""
    prs = sorted(gh.merged(), key=lambda p: p['mergedAt'])
    wiki.call('PUT', f'/api/projects/{SLUG}', {'name': 'Ogaspendio', 'summary': 'Control de gastos personal: funciona sin conexión y todo se puede deshacer.'})
    known = {h['pr_url'] for h in wiki.call('GET', f'/api/projects/{SLUG}/history')}
    new = [p for p in prs if p['url'] not in known]
    for p in new:
        images = []
        for path in shots(p['body']):
            data = gh.file(path, p['mergeCommit']['oid'])
            images.append(wiki.call('POST', '/api/uploads', data, 'image/png' if path.endswith('png') else 'image/jpeg')['url'])
        entry = {'project': SLUG, 'task': task(p['title']), 'title': p['title'], 'summary': section(p['body'], 'Resumen para la wiki') or p['title'], 'pr_url': p['url'], 'screenshots': images, 'visibility': 'public'}
        try:
            wiki.call('POST', '/api/history', entry)
        except urllib.error.HTTPError as e:
            if e.code != 422:
                raise
            wiki.call('POST', '/api/history', {**entry, 'visibility': 'private'})  # contenido sensible: se guarda, pero no se enseña
            log(f"aviso: el PR {p['number']} se ha publicado como privado")
        log(f"historial: {p['title']}")
    for name, path, visibility in PAGES:
        body = gh.file(path).decode()
        page(wiki, name, re.search(r'^# (.+)$', body, re.M)[1], body, visibility)
    page(wiki, 'historial-de-cambios', 'Historial de cambios', changelog(prs), 'public')
    return len(new)


def page(wiki, name, title, body, visibility):
    path = f'/api/projects/{SLUG}/pages/{name}'
    try:
        old = wiki.call('GET', path)
        if old.get('body') == body and old.get('title') == title:
            return
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
    wiki.call('PUT', path, {'title': title, 'body': body, 'visibility': visibility})


def main():
    if '--comprobar' in sys.argv:
        error = summary_error(os.environ.get('PR_BODY'))
        print(error or 'OK: el resumen para la wiki está completo')
        return 1 if error else 0
    token = os.environ.get('WIKI_API_TOKEN') or subprocess.run(['docker', 'exec', 'wiki', 'cat', '/data/api-token'], capture_output=True, text=True, check=True).stdout.strip()
    print('entradas nuevas:', publish(GitHub(), Wiki(os.environ.get('WIKI_URL', 'http://localhost:4200'), token)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
