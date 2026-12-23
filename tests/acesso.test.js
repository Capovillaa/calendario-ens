import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizarEmail } from '../js/acesso.js';

test('normalizarEmail aceita qualquer provedor e padroniza', () => {
  assert.equal(normalizarEmail('maria@yahoo.com.br'), 'maria@yahoo.com.br');
  assert.equal(normalizarEmail('  Jose.Silva@Outlook.COM '), 'jose.silva@outlook.com');
  assert.equal(normalizarEmail('ana+ens@bol.com.br'), 'ana+ens@bol.com.br');
});

test('normalizarEmail recusa o que não é e-mail', () => {
  for (const ruim of ['', '   ', null, undefined, 'maria', 'maria@', '@yahoo.com', 'maria@yahoo', 'maria@yahoo.',
    'ma ria@yahoo.com', 'a@b@c.com', 'a/b@c.com', `${'x'.repeat(250)}@a.com`]) {
    assert.equal(normalizarEmail(ruim), null, String(ruim));
  }
});
