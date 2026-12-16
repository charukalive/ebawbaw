import { initializeApp } from "https://www.gstatic.com/firebasejs/12.2.1/firebase-app.js";
import { getFirestore, collection, onSnapshot, addDoc, doc, updateDoc, writeBatch, deleteDoc, getDoc, enableIndexedDbPersistence, setDoc } from "https://www.gstatic.com/firebasejs/12.2.1/firebase-firestore.js";
import { getStorage, ref, uploadString, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.2.1/firebase-storage.js";
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/12.2.1/firebase-auth.js";

const { utils, writeFileXLSX, read } = XLSX;
const { jsPDF } = window.jspdf;

const firebaseConfig = {
    apiKey: "AIzaSyAnyzqtkbghS8Nj4ynFrwnRrfY5zSQ-83Q",
    authDomain: "dashboard-animal-ff99d.firebaseapp.com",
    projectId: "dashboard-animal-ff99d",
    storageBucket: "dashboard-animal-ff99d.firebasestorage.app",
    messagingSenderId: "99662620659",
    appId: "1:99662620659:web:422780e526803bd8dd5486"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const storage = getStorage(app);
const auth = getAuth(app);

enableIndexedDbPersistence(db).catch(err => {
    console.warn('Persistence error:', err);
});

export { db, auth, storage, utils, writeFileXLSX, read, jsPDF };
export { collection, onSnapshot, addDoc, doc, updateDoc, writeBatch, deleteDoc, getDoc, setDoc };
export { ref, uploadString, getDownloadURL };
export { onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut };
