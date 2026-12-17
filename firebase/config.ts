// firebase/config.ts
import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

export const firebaseConfig = {
  apiKey: "AIzaSyCX0UMAT4RVvUv7flJsjCy6ESba3y6WtGg",
  authDomain: "down-the-line-88033.firebaseapp.com",
  projectId: "down-the-line-88033",
  storageBucket: "down-the-line-88033.firebasestorage.app",
  messagingSenderId: "186290228799",
  appId: "1:186290228799:web:96d73b4096bf49f76bb28a",
  measurementId: "G-L43SPDHEXB"
};

// Initialiser Firebase Applikationen
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// Eksportér de services, vi skal bruge
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

export default app;