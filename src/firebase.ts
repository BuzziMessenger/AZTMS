// @ts-nocheck
import { initializeApp, getApps } from "firebase/app";
import { getFirestore } from "firebase/firestore";
const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "",
};
export const firebaseConfigMissing = !cfg.apiKey || !cfg.projectId || !cfg.appId;
export const firebaseConfig = cfg;
let app: any = null; let db: any = null;
try { if (!firebaseConfigMissing) { app = getApps().length ? getApps()[0] : initializeApp(cfg); db = getFirestore(app); } } catch (e) { console.error("Firebase init fout", e); }
export { app };
export const firestoreDb = db;
