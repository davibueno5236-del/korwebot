// ============================================================
// Configuração do site do KorweBot — EDITE AQUI
// ============================================================
// Feedback de ajuda/bug/denúncia/comprovante:
// - feedbackEndpoint: rota /api/feedback do site oficial, que
//   grava ajuda/feedback/denúncia/comprovante no Upstash Redis
//   (variáveis UPSTASH_REDIS_REST_URL/TOKEN na Vercel). Se o envio falhar, a mensagem
//   volta para a fila local do navegador, com opção de
//   copiar/compartilhar — nunca fingimos envio.
// Veja o README.md, seção "Feedback que chega de verdade".
window.KORWE_CONFIG = {
  feedbackEndpoint: "/api/feedback",
  // Domínio oficial do KorweBot.
  siteUrl: "https://korwebot.pages.dev",
  supportEmail: "",
  // Modo servidor sem limite diário de mensagens. Os valores abaixo são
  // de apoio opcional ao desenvolvimento (Pix para a chave abaixo);
  // o uso já é liberado, sem ativação.
  // paymentLink: alternativa futura (link de pagamento), se existir.
  paymentLink: "",
  pixKey: "56640d7b-079e-43b5-bd2a-1a74459d804e",
  // Nuvem (contas + sincronização automática): configuração
  // PÚBLICA do app web do Firebase (não é segredo; a proteção são
  // as regras do Firestore + login). null desligaria a nuvem e
  // voltaria ao comportamento local. webClientId (Web client ID
  // do Google, identificador público) liga o botão "Entrar com
  // Google". Regras do Firestore publicadas em 2026-12-11.
  // Ver firebase/NUVEM.md.
  firebase: {
    apiKey: "AIzaSyAj0zNXFEsAIkuGDsTz0M0D5sV6NsEey3E",
    authDomain: "korwebot.firebaseapp.com",
    projectId: "korwebot",
    storageBucket: "korwebot.firebasestorage.app",
    messagingSenderId: "123225884903",
    appId: "1:123225884903:web:8115c998c65dcbddc23a42",
    webClientId: "123225884903-5qmglkf7sus5akjsnh6ei70qpt35d692.apps.googleusercontent.com"
  },
  plusPrice: "R$ 14,90/semana",
  megaPlusPrice: "R$ 49,90/mês",
  // Sem anúncios: o plano Hobby da Vercel proíbe uso comercial/AdSense.
};
