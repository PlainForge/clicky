import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_API_KEY,
  authDomain: "clickyio.firebaseapp.com",
  projectId: "clickyio",
  storageBucket: "clickyio.firebasestorage.app",
  messagingSenderId: "148562574486",
  appId: "1:148562574486:web:4b494ac7629fa6a7d7d6b7",
  measurementId: "G-P4TZTK7EE4"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
