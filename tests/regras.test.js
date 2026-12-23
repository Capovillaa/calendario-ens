// Testes das regras do Firestore (firestore.rules.exemplo) no emulador, sem tocar no banco real.
// Uso: npm run test:regras. No `npm test` comum, sem emulador, eles são pulados.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const HOST = process.env.FIRESTORE_EMULATOR_HOST;
const PROJETO = 'demo-ens';
const BASE = `http://${HOST}/v1/projects/${PROJETO}/databases/(default)/documents`;
const opcoes = { skip: !HOST && 'precisa do emulador (npm run test:regras)' };

const FIXO = 'pessoa1@exemplo.com';
const CONVIDADO = 'maria@yahoo.com.br';
const OUTRO = 'jose@outlook.com';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

/** Token sem assinatura: só o emulador aceita. */
function token(email, confirmado = true) {
  const agora = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({
    iss: `https://securetoken.google.com/${PROJETO}`, aud: PROJETO, sub: email, user_id: email,
    iat: agora, exp: agora + 3600, auth_time: agora,
    email, email_verified: confirmado, firebase: { sign_in_provider: 'password', identities: {} },
  })}.`;
}

async function pedir(caminho, quem, metodo = 'GET', corpo) {
  const headers = { 'Content-Type': 'application/json' };
  if (quem) headers.Authorization = `Bearer ${quem}`;
  const r = await fetch(`${BASE}${caminho}`, { method: metodo, headers, body: corpo && JSON.stringify(corpo) });
  await r.text();
  return r.status;
}

const nomeDoDoc = (caminho) => `projects/${PROJETO}/databases/(default)/documents/${caminho}`;

function gravar(caminho, quem, campos, campoDaHora) {
  return pedir(':commit', quem, 'POST', {
    writes: [{
      update: { name: nomeDoDoc(caminho), fields: campos },
      ...(campoDaHora && { updateTransforms: [{ fieldPath: campoDaHora, setToServerValue: 'REQUEST_TIME' }] }),
    }],
  });
}

const liberar = (email, tok, por, extra = {}) => gravar(
  `acessos/${email}`, tok, { criadoPor: { stringValue: por }, ...extra }, 'criadoEm',
);
const remover = (email, tok) => pedir(`/acessos/${encodeURIComponent(email)}`, tok, 'DELETE');
const salvarMes = (tok, extra = {}) => gravar('calendarios/2026-08', tok, {
  ano: { integerValue: '2026' }, mes: { integerValue: '8' }, eventos: { arrayValue: { values: [] } }, ...extra,
}, 'atualizadoEm');
const lerMes = (tok) => pedir('/calendarios/2026-08', tok);

const OK = 200;
const NEGADO = 403;

if (HOST) {
  beforeEach(async () => {
    await fetch(`http://${HOST}/emulator/v1/projects/${PROJETO}/databases/(default)/documents`, { method: 'DELETE' });
    assert.equal(await salvarMes('owner'), OK);
  });
}

test('e-mail fixo lê e grava o calendário', opcoes, async () => {
  assert.equal(await lerMes(token(FIXO)), OK);
  assert.equal(await salvarMes(token(FIXO)), OK);
  assert.equal(await salvarMes(token(FIXO), { extra: { stringValue: 'x' } }), NEGADO);
  assert.equal(await pedir('/calendarios/2026-08', token(FIXO), 'DELETE'), NEGADO);
});

test('quem não foi liberado não lê, não grava e não se libera sozinho', opcoes, async () => {
  for (const quem of [null, token(CONVIDADO)]) {
    assert.equal(await lerMes(quem), NEGADO);
    assert.equal(await salvarMes(quem), NEGADO);
    assert.equal(await pedir('/acessos', quem), NEGADO);
    assert.equal(await pedir(`/acessos/${CONVIDADO}`, quem), NEGADO);
    assert.equal(await liberar(CONVIDADO, quem, CONVIDADO), NEGADO);
  }
});

test('convidado passa a ler e gravar, e também libera outra pessoa', opcoes, async () => {
  assert.equal(await liberar(CONVIDADO, token(FIXO), FIXO), OK);
  assert.equal(await lerMes(token(CONVIDADO)), OK);
  assert.equal(await salvarMes(token(CONVIDADO)), OK);
  assert.equal(await pedir('/acessos', token(CONVIDADO)), OK);
  assert.equal(await liberar(OUTRO, token(CONVIDADO), CONVIDADO), OK);
  assert.equal(await lerMes(token(OUTRO)), OK);
});

test('e-mail não confirmado nunca entra, mesmo liberado ou fixo', opcoes, async () => {
  assert.equal(await liberar(CONVIDADO, token(FIXO), FIXO), OK);
  for (const email of [CONVIDADO, FIXO]) {
    assert.equal(await lerMes(token(email, false)), NEGADO);
    assert.equal(await liberar(OUTRO, token(email, false), email), NEGADO);
  }
});

test('maiúsculas no e-mail da conta não atrapalham', opcoes, async () => {
  assert.equal(await liberar(CONVIDADO, token(FIXO), FIXO), OK);
  assert.equal(await lerMes(token('Maria@Yahoo.com.br')), OK);
  assert.equal(await lerMes(token('Pessoa1@Exemplo.com')), OK);
});

test('remover tira o acesso na hora; e-mail fixo continua entrando', opcoes, async () => {
  assert.equal(await liberar(CONVIDADO, token(FIXO), FIXO), OK);
  assert.equal(await liberar(OUTRO, token(FIXO), FIXO), OK);
  assert.equal(await remover(OUTRO, token(CONVIDADO)), OK);
  assert.equal(await lerMes(token(OUTRO)), NEGADO);
  assert.equal(await remover(FIXO, token(CONVIDADO)), OK);
  assert.equal(await lerMes(token(FIXO)), OK);
});

test('convite inválido é recusado', opcoes, async () => {
  const t = token(FIXO);
  assert.equal(await liberar('Maria@yahoo.com', t, FIXO), NEGADO, 'maiúsculas');
  assert.equal(await liberar('sem-arroba', t, FIXO), NEGADO, 'sem arroba');
  assert.equal(await liberar('a@b', t, FIXO), NEGADO, 'sem domínio completo');
  assert.equal(await liberar(CONVIDADO, t, OUTRO), NEGADO, 'em nome de outra pessoa');
  assert.equal(await liberar(CONVIDADO, t, FIXO, { nome: { stringValue: 'x' } }), NEGADO, 'campo a mais');
  assert.equal(await liberar(CONVIDADO, t, FIXO), OK);
  assert.equal(await liberar(CONVIDADO, t, FIXO), NEGADO, 'alterar convite existente');
});

test('qualquer outra coleção continua bloqueada', opcoes, async () => {
  assert.equal(await gravar('outra/x', token(FIXO), { a: { stringValue: 'b' } }), NEGADO);
});
