// =====================================================
// FIREBASE — LOGIN + SINCRONIZAÇÃO NA NUVEM (app Fiado)
// Este arquivo não mexe na lógica do app (script principal).
// Ele só expõe window.CloudSync com funções prontas pra usar.
//
// Documento deste app: fiado_usuarios/{uid}, campo "caderneta"
// ({ pessoas: [...], updatedAt }). O Dashboards LÊ esse mesmo documento
// para gerar os avisos de cobrança — não mude o nome da coleção nem do campo.
// =====================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";

import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";

import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";

// ===========================
// CONFIGURAÇÃO DO SEU PROJETO
// ===========================

const firebaseConfig = {
  apiKey: "AIzaSyCQBwZU8NK9YTGrnI-1-XDUhRGcmn3vMHs",
  authDomain: "ajuste-financeiro.firebaseapp.com",
  projectId: "ajuste-financeiro",
  storageBucket: "ajuste-financeiro.firebasestorage.app",
  messagingSenderId: "1084264963597",
  appId: "1:1084264963597:web:fbf369dfa8e5dcb1d1bf44"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
// Cache offline que funciona com o app aberto em várias abas, e conexão por
// "long polling", que passa por proxies/firewalls de rede corporativa
// (a conexão em tempo real padrão costuma ser bloqueada no PC do trabalho).
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  experimentalForceLongPolling: true
});

let pararDeOuvirSnapshot = null;

function referenciaDoUsuario(uid) {
  // Coleção exclusiva deste app — cada app da mesma conta Firebase
  // usa seu próprio nome de coleção pra não sobrescrever os outros.
  return doc(db, "fiado_usuarios", uid);
}

// ===========================
// API EXPOSTA PRO script principal
// ===========================

window.CloudSync = {

  onAuthStateChanged(callback) {
    return onAuthStateChanged(auth, callback);
  },

  login(email, senha) {
    return signInWithEmailAndPassword(auth, email, senha);
  },

  cadastrar(email, senha) {
    return createUserWithEmailAndPassword(auth, email, senha);
  },

  logout() {
    return signOut(auth);
  },

  // Troca por inteiro cada campo de nível superior enviado (sem mesclar por dentro,
  // pra pessoas apagadas não "ressuscitarem"). O JSON.parse/stringify tira valores
  // "undefined", que o Firestore recusa.
  async salvarNaNuvem(uid, dados) {
    const limpo = JSON.parse(JSON.stringify(dados));
    await setDoc(referenciaDoUsuario(uid), limpo, { mergeFields: Object.keys(limpo) });
  },

  // Busca direto do servidor (não do cache local). Se estiver offline, cai pro cache.
  // Retorna null SOMENTE quando o documento realmente não existe.
  // Se não deu pra saber (sem rede e sem cache), LANÇA ERRO — quem chama não deve
  // tratar isso como "não existe" e gravar por cima.
  async buscarDaNuvem(uid) {
    let snap;
    try { snap = await getDocFromServer(referenciaDoUsuario(uid)); }
    catch (e) { snap = await getDoc(referenciaDoUsuario(uid)); }
    if (!snap.exists()) {
      if (snap.metadata && snap.metadata.fromCache) throw new Error("sem-confirmacao-do-servidor");
      return null;
    }
    return snap.data();
  },

  // Só repassa mudanças confirmadas pelo servidor: ignora o "eco" do próprio salvamento
  // e a cópia antiga guardada no aparelho (que poderia estar atrás da nuvem).
  ouvirMudancas(uid, callback, aoErrar) {
    if (pararDeOuvirSnapshot) pararDeOuvirSnapshot();
    pararDeOuvirSnapshot = onSnapshot(referenciaDoUsuario(uid), (snap) => {
      if (snap.metadata.hasPendingWrites || snap.metadata.fromCache) return;
      if (snap.exists()) callback(snap.data());
    }, (e) => { if (aoErrar) aoErrar(e); });
  },

  pararDeOuvir() {
    if (pararDeOuvirSnapshot) {
      pararDeOuvirSnapshot();
      pararDeOuvirSnapshot = null;
    }
  }
};

// Avisa o script principal que já pode usar o CloudSync
window.dispatchEvent(new Event("cloudsync-pronto"));
