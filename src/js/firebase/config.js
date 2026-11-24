// Importar las funciones necesarias del SDK de Firebase
import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

// Configuración de tu aplicación web en Firebase
const firebaseConfig = {
  apiKey: "AIzaSyB3J3vhVvaNsNPYXJ_pB5jl147lHDRhN18",
  authDomain: "optosalud-20faf.firebaseapp.com",
  projectId: "optosalud-20faf",
  storageBucket: "optosalud-20faf.firebasestorage.app",
  messagingSenderId: "784977168021",
  appId: "1:784977168021:web:a5def6ab9319436a2e3d9c"
};

// Inicializar Firebase
const app = initializeApp(firebaseConfig);

// Inicializar y exportar servicios principales
export const db = getFirestore(app);
export const auth = getAuth(app);
export default app;