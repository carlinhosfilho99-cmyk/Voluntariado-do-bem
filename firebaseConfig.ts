import { initializeApp } from "firebase/app";
import { getFirestore, Firestore } from "firebase/firestore";

// ATENÇÃO: Substitua os valores abaixo pelos dados do seu projeto no Firebase Console
// Vá em Project Settings > General > Your apps > SDK setup and configuration
const firebaseConfig = {
  apiKey: "SUA_API_KEY_AQUI",
  authDomain: "SEU_PROJETO.firebaseapp.com",
  projectId: "SEU_PROJECT_ID",
  storageBucket: "SEU_PROJETO.appspot.com",
  messagingSenderId: "SEU_SENDER_ID",
  appId: "SEU_APP_ID"
};

// Verifica se o usuário configurou as chaves ou se ainda estão com os valores padrão
export const isFirebaseConfigured = firebaseConfig.apiKey !== "SUA_API_KEY_AQUI" && 
                                    firebaseConfig.projectId !== "SEU_PROJECT_ID";

let app;
let db: Firestore;

if (isFirebaseConfigured) {
  try {
    app = initializeApp(firebaseConfig);
    db = getFirestore(app);
    console.log("Firebase inicializado com sucesso.");
  } catch (error) {
    console.error("Erro ao inicializar Firebase:", error);
  }
} else {
  console.warn("Firebase não configurado. O app rodará em modo local (LocalStorage).");
}

export { db };
