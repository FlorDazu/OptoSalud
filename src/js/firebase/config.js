// Importar las funciones necesarias del SDK de Firebase
import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { getAnalytics } from "firebase/analytics";

// Configuración de tu aplicación web en Firebase
const firebaseConfig = {
  apiKey: "AIzaSyApsw3oLGWAPFfrFOelg5Hu7v_dccV50EE",
  authDomain: "optosalud-d96b3.firebaseapp.com",
  projectId: "optosalud-d96b3",
  storageBucket: "optosalud-d96b3.firebasestorage.app",
  messagingSenderId: "162082416641",
  appId: "1:162082416641:web:73fa67cd6690b887b1f800",
  measurementId: "G-NQZG58LRE5"
};

// Inicializar Firebase
const app = initializeApp(firebaseConfig);

// Inicializar Analytics (solo si el entorno lo soporta en navegador)
export const analytics = typeof window !== "undefined" ? getAnalytics(app) : null;

// Inicializar y exportar servicios principales
export const db = getFirestore(app);
export const auth = getAuth(app);
export default app;