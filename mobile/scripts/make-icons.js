// mobile/scripts/make-icons.js - Gera as imagens de origem do ícone e da abertura a partir
// de build/logo.svg; depois "npx capacitor-assets generate --android" cria os tamanhos.

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const OUT = path.resolve(__dirname, '..', 'assets');
const logo = fs.readFileSync(path.resolve(__dirname, '..', '..', 'build', 'logo.svg'));

async function onCanvas(size, logoSize, background, file) {
  const mark = await sharp(logo, { density: 600 }).resize(logoSize, logoSize).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: mark, gravity: 'center' }])
    .png()
    .toFile(path.join(OUT, file));
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const clear = { r: 0, g: 0, b: 0, alpha: 0 };
  await onCanvas(1024, 760, { r: 255, g: 255, b: 255, alpha: 1 }, 'icon-only.png');
  // Ícone adaptativo: o capacitor-assets já encolhe esta imagem para a área visível (72dp),
  // onde a zona segura é um círculo de 66dp (raio ~469px aqui). A ponta da fita do logo fica
  // a 1,235 x meio lado do centro, logo 730px é o maior tamanho que nenhuma máscara corta.
  await onCanvas(1024, 730, clear, 'icon-foreground.png');
  await sharp({ create: { width: 1024, height: 1024, channels: 4, background: '#ffffff' } }).png().toFile(path.join(OUT, 'icon-background.png'));
  await onCanvas(2732, 520, '#f7f3ea', 'splash.png');
  await onCanvas(2732, 520, '#15171c', 'splash-dark.png');
  console.log('assets/ pronto');
}

main().catch((error) => { console.error(error); process.exit(1); });
