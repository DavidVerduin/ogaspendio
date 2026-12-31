"""La publicación de la APK, con las herramientas de Android y de GitHub sustituidas por otras que contestan lo que se les diga."""
import pathlib, re, subprocess, tempfile, unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
OWN = (ROOT / 'android/firma.sha256').read_text().strip()


class Publicar(unittest.TestCase):
    def run_it(self, code=30, signer=OWN, debug=False, last='apk-29', args=None):
        with tempfile.TemporaryDirectory() as d:
            d = pathlib.Path(d); tools = d / 'sdk/build-tools/35.0.0'; tools.mkdir(parents=True); (d / 'app.apk').write_text('apk'); (d / 'bin').mkdir()
            def tool(path, body): path.write_text(f'#!/bin/bash\n{body}\n'); path.chmod(0o755)
            tool(tools / 'aapt2', f"echo \"package: name='x' versionCode='{code}' versionName='1.0.{code}'\"" + ('; echo application-debuggable' if debug else ''))
            tool(tools / 'apksigner', f'echo "Signer #1 certificate SHA-256 digest: {signer}"' if signer else 'echo DOES NOT VERIFY; exit 1')
            tool(d / 'bin/gh', f'if [ "$2" = list ]; then echo {last.removeprefix("apk-")}; else echo "$*" >>{d}/hecho; fi')
            r = subprocess.run([ROOT / 'scripts/publicar-apk.sh', *(args or [d / 'app.apk'])], capture_output=True, text=True, env={'PATH': f'{d}/bin:/usr/bin:/bin', 'ANDROID_HOME': str(d / 'sdk'), 'TMPDIR': str(d), 'HOME': str(d)})
            return r.returncode, r.stdout + r.stderr, (d / 'hecho').read_text() if (d / 'hecho').exists() else ''

    def test_T32_publica_la_que_es_mayor_y_va_firmada_con_la_clave_de_siempre(self):
        code, out, done = self.run_it(); self.assertEqual(code, 0, out); self.assertIn('release create apk-30', done); self.assertIn('ogaspendio.apk', done)

    def test_T32_no_publica_ninguna_otra(self):
        for why, o in {'no es mayor': {'code': 29}, 'otra clave': {'signer': 'ab' * 32}, 'no está firmada': {'signer': ''}, 'es de pruebas': {'debug': True}}.items():
            with self.subTest(why): code, out, done = self.run_it(**o); self.assertNotEqual(code, 0); self.assertIn(why, out); self.assertEqual(done, '')

    def test_T32_el_numero_sale_de_los_cambios_fusionados_y_se_comprueba_antes_de_publicar(self):
        job = re.search(r'^  apk:.*?(?=^  docker:)', (ROOT / '.github/workflows/ci.yml').read_text(encoding='utf8'), re.S | re.M)[0]
        self.assertIn("github.event_name == 'push'", job); self.assertIn('fetch-depth: 0', job); self.assertIn('n=$(git rev-list --count HEAD)', job); self.assertLess(job.index('apk.sh release "$n"'), job.index('publicar-apk.sh')); self.assertNotIn('gh release create', job)

    def test_la_web_se_publica_despues_y_sabe_cual_es_la_ultima(self):
        self.assertEqual(self.run_it(args=['--ultima'])[:2], (0, '29\n'))
        job = re.search(r'^  docker:.*', (ROOT / '.github/workflows/ci.yml').read_text(encoding='utf8'), re.S | re.M)[0]; self.assertIn('needs: [listo, apk]', job); self.assertIn('build-args: APK_CODE=', job)


if __name__ == '__main__':
    unittest.main()
