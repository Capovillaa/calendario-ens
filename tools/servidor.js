// Servidor local para testar: serve os arquivos e aplica os mesmos cabeçalhos do vercel.json
// (inclusive a Content-Security-Policy), para os problemas aparecerem aqui e não em produção.
// Uso: node tools/servidor.js  →  http://localhost:5173
//      node tools/servidor.js --local  →  http://localhost:5174, ignora o Firebase e roda em modo local (dados só no navegador)
//      npm run dev:emulador  →  http://localhost:5175, ligado aos emuladores do Firebase (nada vai para o banco real)

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const MODO_LOCAL = process.argv.includes('--local');
const MODO_EMULADOR = process.argv.includes('--emulador');
const PORTA = Number(process.env.PORT) || (MODO_LOCAL ? 5174 : MODO_EMULADOR ? 5175 : 5173);
const CONFIG_VAZIA = "export const firebaseConfig = { apiKey: '', authDomain: '', projectId: '', appId: '' };\n";
const { emulators } = JSON.parse(await readFile(join(RAIZ, 'firebase.json'), 'utf8'));
const URL_AUTH = `http://127.0.0.1:${emulators.auth.port}`;
const URL_FIRESTORE = `http://127.0.0.1:${emulators.firestore.port}`;
const CONFIG_EMULADOR = `export const firebaseConfig = ${JSON.stringify({
  apiKey: 'demo', authDomain: 'demo-ens.firebaseapp.com', projectId: 'demo-ens', appId: 'demo',
  emulador: { auth: URL_AUTH, firestore: emulators.firestore.port },
})};\n`;
const CONFIG = MODO_LOCAL ? CONFIG_VAZIA : MODO_EMULADOR ? CONFIG_EMULADOR : null;

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

const vercel = JSON.parse(await readFile(join(RAIZ, 'vercel.json'), 'utf8'));

function cabecalhos(caminho) {
  const saida = {};
  for (const regra of vercel.headers) {
    const re = new RegExp('^' + regra.source.replace(/\(\.\*\)/g, '.*') + '$');
    if (re.test(caminho)) for (const h of regra.headers) saida[h.key] = h.value;
  }
  if (MODO_EMULADOR && saida['Content-Security-Policy']) {
    saida['Content-Security-Policy'] = saida['Content-Security-Policy']
      .replace('connect-src', `connect-src ${URL_AUTH} ${URL_FIRESTORE}`)
      .replace('frame-src', `frame-src ${URL_AUTH}`);
  }
  delete saida['Strict-Transport-Security']; // não faz sentido em http://localhost
  return saida;
}

createServer(async (req, res) => {
  const caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let arquivo = normalize(join(RAIZ, caminho));
  if (!arquivo.startsWith(RAIZ.replace(/[\\/]$/, '') + sep) && arquivo !== RAIZ) {
    res.writeHead(403).end();
    return;
  }
  try {
    if ((await stat(arquivo)).isDirectory()) arquivo = join(arquivo, 'index.html');
    const corpo = CONFIG && caminho === '/js/firebase-config.js' ? CONFIG : await readFile(arquivo);
    res.writeHead(200, {
      'Content-Type': TIPOS[extname(arquivo)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
      ...cabecalhos(caminho),
    });
    res.end(corpo);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Não encontrado');
  }
}).listen(PORTA, () => console.log(`Calendário ENS em http://localhost:${PORTA}${MODO_LOCAL ? ' (modo local)' : MODO_EMULADOR ? ' (emuladores)' : ''}`));
