// mobile/scripts/build.js - Junta o código (src + src/shared do desktop) em www/app.js
// e copia o HTML, o CSS e o ícone. Os dados (www/data) vêm de build-data.js.

const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { patchPdfWorker } = require('../../src/shared/utils/pdf-worker-patch');

const MOBILE = path.resolve(__dirname, '..');
const ROOT = path.resolve(MOBILE, '..');
const SRC = path.join(MOBILE, 'src');
const WWW = path.join(MOBILE, 'www');
const watch = process.argv.includes('--watch');

function copyDir(from, to, filter) {
  fs.mkdirSync(to, { recursive: true });
  fs.readdirSync(from).filter((name) => filter.test(name)).forEach((name) => {
    const target = path.join(to, name);
    const source = path.join(from, name);
    if (!fs.existsSync(target) || fs.statSync(target).mtimeMs < fs.statSync(source).mtimeMs) fs.copyFileSync(source, target);
  });
}

async function main() {
  fs.mkdirSync(WWW, { recursive: true });
  if (!fs.existsSync(path.join(WWW, 'data', 'bibles'))) {
    console.log('www/data ainda não existe: a converter as Bíblias…');
    require('child_process').execFileSync(process.execPath, ['--no-warnings', path.join(__dirname, 'build-data.js')], { stdio: 'inherit' });
  }

  const copyStatic = () => {
    fs.copyFileSync(path.join(SRC, 'index.html'), path.join(WWW, 'index.html'));
    fs.copyFileSync(path.join(SRC, 'styles.css'), path.join(WWW, 'styles.css'));
    fs.copyFileSync(path.join(ROOT, 'build', 'icons', '128x128.png'), path.join(WWW, 'icon.png'));
    // Cartão do versículo: as mesmas fontes (OFL) e os mesmos fundos do QuickWord do desktop
    copyDir(path.join(ROOT, 'src', 'assets', 'fonts'), path.join(WWW, 'fonts'), /\.ttf$/i);
    copyDir(path.join(ROOT, 'src', 'modules', 'quickword', 'share-backgrounds'), path.join(WWW, 'share-backgrounds'), /\.(jpe?g|png|webp)$/i);
    // Leitor de documentos: o pdf.js (versão "legacy", para WebViews mais antigas) só carrega ao abrir
    // um PDF. Com extensão .js, para o WebView do Android o servir como JavaScript (módulo e worker).
    const pdfjs = path.join(path.dirname(require.resolve('pdfjs-dist/package.json', { paths: [MOBILE] })), 'legacy', 'build');
    fs.mkdirSync(path.join(WWW, 'vendor'), { recursive: true });
    fs.copyFileSync(path.join(pdfjs, 'pdf.min.mjs'), path.join(WWW, 'vendor', 'pdf.min.js'));
    // O worker vai com o ajuste que mantém os tracinhos (U+00AD) no texto
    const worker = fs.readFileSync(path.join(pdfjs, 'pdf.worker.min.mjs'), 'utf8');
    const patched = patchPdfWorker(worker);
    if (!patched) console.warn('[build] pdf.worker: o ajuste dos tracinhos não se aplica a esta versão do pdf.js');
    fs.writeFileSync(path.join(WWW, 'vendor', 'pdf.worker.min.js'), patched || worker);
  };
  copyStatic();

  const options = {
    entryPoints: [path.join(SRC, 'main.js')],
    bundle: true,
    outfile: path.join(WWW, 'app.js'),
    format: 'iife',
    platform: 'browser',
    target: ['chrome89'],
    sourcemap: watch ? 'inline' : false,
    minify: !watch,
    legalComments: 'none',
    logLevel: 'info',
    loader: { '.json': 'json' }
  };

  if (watch) {
    const ctx = await esbuild.context({ ...options, plugins: [{ name: 'static', setup(build) { build.onEnd(copyStatic); } }] });
    await ctx.watch();
    console.log('A observar alterações…');
  } else {
    await esbuild.build(options);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
