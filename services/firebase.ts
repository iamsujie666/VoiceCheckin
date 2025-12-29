import { initializeApp } from "firebase/app";
import { getDatabase, ref, push, onValue, set, remove, serverTimestamp, query, limitToLast } from "firebase/database";

// Configuration provided by user
const firebaseConfig = {
  apiKey: "AIzaSyBporwl5a49qrf-yL8-t7QQtel8DS23qoM",
  authDomain: "voicecheckin-f8bb2.firebaseapp.com",
  // Inferred Database URL from project ID
  databaseURL: "https://voicecheckin-f8bb2-default-rtdb.firebaseio.com",
  projectId: "voicecheckin-f8bb2",
  storageBucket: "voicecheckin-f8bb2.firebasestorage.app",
  messagingSenderId: "750860146552",
  appId: "1:750860146552:web:97e0eb664eddc81d629a8d"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

export { db, ref, push, onValue, set, remove, serverTimestamp, query, limitToLast };