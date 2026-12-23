// Regras de acesso sem DOM nem Firebase (testável): e-mails e mensagens de erro do login.

export const SENHA_MINIMA = 8;

/** Padroniza o e-mail (sem espaços nas pontas, minúsculas) ou devolve null se não parecer um e-mail.
 *  A mesma validação existe nas regras do Firestore (`conviteValido`). */
export function normalizarEmail(texto) {
  const email = String(texto ?? '').trim().toLowerCase();
  return email.length <= 254 && /^[^@/\s]+@[^@/\s]+\.[^@/\s.]+$/.test(email) ? email : null;
}

const MENSAGENS = {
  'auth/unauthorized-domain': 'Este endereço do site ainda não foi autorizado no Firebase.',
  'auth/unauthorized-continue-uri': 'Este endereço do site ainda não foi autorizado no Firebase.',
  'auth/operation-not-allowed': 'O login com e-mail e senha ainda não foi ativado no Firebase.',
  'auth/email-already-in-use':
    'Este e-mail já tem cadastro. Toque em "Já tenho senha" ou entre com o Google.',
  'auth/weak-password': `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`,
  'auth/too-many-requests': 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.',
};
const CREDENCIAL_ERRADA = 'E-mail ou senha incorretos. Se é a sua primeira vez aqui, toque em "Criar senha".';
for (const c of ['invalid-credential', 'wrong-password', 'user-not-found']) MENSAGENS[`auth/${c}`] = CREDENCIAL_ERRADA;

export const mensagemDeErro = (codigo) => MENSAGENS[codigo]
  ?? 'Não foi possível continuar. Verifique a internet e tente de novo.';
