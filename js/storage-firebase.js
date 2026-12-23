// Dados na nuvem com Firebase (Auth com Google ou e-mail e senha + Firestore).
// Só é carregado quando js/firebase-config.js está preenchido.
//
// Segurança: quem decide quem lê e grava são as regras em `firestore.rules` (e-mails fixos + convidados).
// Só guarda o calendário (ano, mês e eventos) e a lista de convidados (e-mail, quem liberou e quando).
// As senhas ficam no Firebase Authentication; o app nunca as grava.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail,
  connectAuthEmulator,
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, getDoc, onSnapshot, setDoc, deleteDoc, getDocs, collection, serverTimestamp, connectFirestoreEmulator,
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';

import { firebaseConfig } from './firebase-config.js';
import { limparDocumento, idDoMes } from './calendar.js';

const COLECAO = 'calendarios';
const ACESSOS = 'acessos';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
auth.languageCode = 'pt';
// Cache local (IndexedDB) para abrir rápido e funcionar sem internet; sincroniza quando voltar.
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

// Só nos testes (node tools/servidor.js --emulador); a configuração publicada não tem este campo.
if (firebaseConfig.emulador) {
  connectAuthEmulator(auth, firebaseConfig.emulador.auth, { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', firebaseConfig.emulador.firestore);
}

export async function iniciar(aoMudarUsuario) {
  onAuthStateChanged(auth, (u) => {
    aoMudarUsuario(u ? { email: u.email, nome: u.displayName || u.email, confirmado: u.emailVerified } : null);
  });
}

export async function entrar() {
  const provedor = new GoogleAuthProvider();
  provedor.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, provedor);
  } catch (erro) {
    // Navegadores que bloqueiam janelas pop-up: tenta pelo redirecionamento.
    if (erro?.code === 'auth/popup-blocked' || erro?.code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provedor);
      return;
    }
    if (erro?.code === 'auth/popup-closed-by-user' || erro?.code === 'auth/cancelled-popup-request') return;
    throw erro;
  }
}

export const sair = () => signOut(auth);

// ---------- E-mail e senha ----------

/** Depois de abrir o link do e-mail, o Firebase mostra um botão que volta para o site. */
const voltarAoSite = () => ({ url: `${location.origin}/` });

export async function entrarComSenha(email, senha) {
  await signInWithEmailAndPassword(auth, email, senha);
}

export async function criarSenha(email, senha) {
  await createUserWithEmailAndPassword(auth, email, senha);
}

export const enviarConfirmacao = () => sendEmailVerification(auth.currentUser, voltarAoSite());

/** true se a pessoa já abriu o link. Renova o token, que é o que as regras do banco conferem. */
export async function conferirConfirmacao() {
  const usuario = auth.currentUser;
  if (!usuario) return false;
  await usuario.reload();
  if (!usuario.emailVerified) return false;
  await usuario.getIdToken(true);
  return true;
}

export const enviarTrocaDeSenha = (email) => sendPasswordResetEmail(auth, email, voltarAoSite());

// ---------- Pessoas com acesso ----------

export function observarAcessos(aoMudar, aoErro) {
  return onSnapshot(
    collection(db, ACESSOS),
    (snap) => aoMudar(snap.docs.map((s) => ({ email: s.id, criadoPor: s.data().criadoPor }))),
    (erro) => aoErro(erro),
  );
}

export async function liberarAcesso(email) {
  await setDoc(doc(db, ACESSOS, email), {
    criadoEm: serverTimestamp(),
    criadoPor: auth.currentUser.email.toLowerCase(),
  });
}

export const removerAcesso = (email) => deleteDoc(doc(db, ACESSOS, email));

export function observarMes(ano, mes, aoMudar, aoErro) {
  return onSnapshot(
    doc(db, COLECAO, idDoMes(ano, mes)),
    (snap) => aoMudar(limparDocumento(snap.exists() ? snap.data() : { ano, mes, eventos: [] }, ano, mes)),
    (erro) => aoErro?.(erro.code === 'permission-denied' ? 'sem-permissao' : 'falha', erro),
  );
}

export async function lerMes(ano, mes) {
  const snap = await getDoc(doc(db, COLECAO, idDoMes(ano, mes)));
  return limparDocumento(snap.exists() ? snap.data() : { ano, mes, eventos: [] }, ano, mes);
}

export async function salvarMes(d) {
  await setDoc(doc(db, COLECAO, idDoMes(d.ano, d.mes)), {
    ano: d.ano,
    mes: d.mes,
    eventos: d.eventos,
    atualizadoEm: serverTimestamp(),
  });
}

export async function listarMeses() {
  const snap = await getDocs(collection(db, COLECAO));
  return snap.docs.map((s) => limparDocumento(s.data()));
}
