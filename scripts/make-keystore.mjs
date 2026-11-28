// Membuat kunci tanda tangan APK (sekali saja) agar update APK bisa menimpa versi lama.
// Jalankan: node scripts/make-keystore.mjs  → hasil di folder ../capung-keystore (DI LUAR repo).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

const dir = resolve('..', 'capung-keystore');
const file = resolve(dir, 'capung.keystore');
mkdirSync(dir, { recursive: true });
if (existsSync(file)) { console.log(`Sudah ada: ${file}`); process.exit(0); }
const pass = randomBytes(18).toString('base64url');
execFileSync('keytool', ['-genkeypair', '-keystore', file, '-alias', 'capung', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-storepass', pass, '-keypass', pass, '-dname', 'CN=Capung'], { stdio: 'inherit' });
writeFileSync(resolve(dir, 'ANDROID_KEYSTORE_PASSWORD.txt'), pass);
writeFileSync(resolve(dir, 'ANDROID_KEYSTORE_BASE64.txt'), readFileSync(file).toString('base64'));
console.log(`\nSelesai. Folder: ${dir}\nTambahkan 2 secret di GitHub (Settings → Secrets and variables → Actions):\n  ANDROID_KEYSTORE_BASE64   = isi file ANDROID_KEYSTORE_BASE64.txt\n  ANDROID_KEYSTORE_PASSWORD = isi file ANDROID_KEYSTORE_PASSWORD.txt\nSimpan folder ini baik-baik (backup) dan JANGAN di-commit.`);
