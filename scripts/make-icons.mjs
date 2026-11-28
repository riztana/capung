// Membuat ikon PWA & sumber ikon Android (Capacitor) dari SVG capung. Jalankan: npm run icons
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';

const dragonfly = (stroke = '#FFFFFF') => `
  <g fill="none" stroke="${stroke}" stroke-linecap="round" stroke-linejoin="round">
    <path d="M256 150 L256 392" stroke-width="22"/>
    <circle cx="256" cy="136" r="26" fill="${stroke}" stroke="none"/>
    <path d="M250 188 C 190 150, 112 146, 86 170 C 70 186, 92 206, 132 204 C 180 202, 226 196, 250 196 Z" fill="${stroke}" fill-opacity=".28" stroke-width="12"/>
    <path d="M262 188 C 322 150, 400 146, 426 170 C 442 186, 420 206, 380 204 C 332 202, 286 196, 262 196 Z" fill="${stroke}" fill-opacity=".28" stroke-width="12"/>
    <path d="M250 222 C 200 214, 130 226, 112 252 C 102 268, 124 280, 160 270 C 196 260, 230 240, 250 232 Z" fill="${stroke}" fill-opacity=".28" stroke-width="12"/>
    <path d="M262 222 C 312 214, 382 226, 400 252 C 410 268, 388 280, 352 270 C 316 260, 282 240, 262 232 Z" fill="${stroke}" fill-opacity=".28" stroke-width="12"/>
  </g>`;
const svg = (bg = true, pad = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  ${bg ? '<rect width="512" height="512" rx="112" fill="#0F766E"/>' : ''}
  <g transform="translate(${pad} ${pad}) scale(${(512 - 2 * pad) / 512})">${dragonfly()}</g></svg>`;
const full = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#0F766E"/><g transform="translate(76 76) scale(.703)">${dragonfly()}</g></svg>`;

mkdirSync('public/icons', { recursive: true });
mkdirSync('assets', { recursive: true });
writeFileSync('public/icons/icon.svg', svg());
const png = (s, size, out) => sharp(Buffer.from(s)).resize(size, size).png().toFile(out);
await png(svg(), 192, 'public/icons/icon-192.png');
await png(svg(), 512, 'public/icons/icon-512.png');
await png(full, 512, 'public/icons/maskable-512.png');
await png(full, 180, 'public/icons/apple-touch-icon.png');
// Sumber untuk @capacitor/assets (dipakai di GitHub Actions saat build APK)
await png(full, 1024, 'assets/icon-only.png');
await png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g transform="translate(116 116) scale(.547)">${dragonfly()}</g></svg>`, 1024, 'assets/icon-foreground.png');
await png('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#0F766E"/></svg>', 1024, 'assets/icon-background.png');
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2732 2732"><rect width="2732" height="2732" fill="#0F766E"/><g transform="translate(1066 1066) scale(1.172)">${dragonfly()}</g></svg>`)).png().toFile('assets/splash.png');
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2732 2732"><rect width="2732" height="2732" fill="#0E1412"/><g transform="translate(1066 1066) scale(1.172)">${dragonfly('#2DD4BF')}</g></svg>`)).png().toFile('assets/splash-dark.png');
console.log('ikon dibuat');
