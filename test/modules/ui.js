import state from './state.js';
import { esc } from './utils.js';

const modal = document.getElementById('appModal');
const closeModalBtn = document.getElementById('closeModal');
const modalHeader = document.getElementById('modalHeader');
const modalBody = document.getElementById('modalBody');
const loadingOverlay = document.getElementById('loading-overlay');
const authContainer = document.getElementById('auth-container');
const dashboardContainer = document.getElementById('dashboard-container');
const errorContainer = document.getElementById('error-container');
const authContent = document.getElementById('auth-content');
const authError = document.getElementById('auth-error');

function closeAppModal() {
    modal.classList.remove('show');
}
window.closeAppModal = closeAppModal;

function showAppAlert(title, message) {
    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-yellow-600">${esc(title)}</h2>`;
    modalBody.innerHTML = `<p>${esc(message)}</p>
        <div class="flex justify-end mt-4">
            <button onclick="window.closeAppModal()" class="bg-gray-500 text-white px-4 py-2 rounded">OK</button>
        </div>`;
    modal.classList.add('show');
}

function showPermissionErrorModal() {
    if (state.permissionErrorShown) return;
    state.permissionErrorShown = true;
    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-red-600">Configuration Required: Permission Denied</h2>`;
    modalBody.innerHTML = `
        <p>The application could not access your data. This is a required one-time setup step for a new Firebase project to grant access to the database and file storage.</p>
        <p class="mt-4 font-semibold">Step 1: Fix Firestore (Database) Rules</p>
        <ol class="list-decimal list-inside text-left mt-2 bg-gray-100 p-4 rounded">
            <li>Go to your <a href="https://console.firebase.google.com/project/dashboard-animal-ff99d/firestore/rules" target="_blank" class="text-blue-500 underline">Firebase Console Firestore Rules</a>.</li>
            <li>Replace all the text in the editor with the rules below.</li>
            <li>Click <strong>Publish</strong>.</li>
        </ol>
        <pre class="bg-gray-800 text-white p-2 rounded mt-2 text-xs"><code>rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}</code></pre>
        <p class="mt-4 font-semibold">Step 2: Fix Storage (File Upload) Rules</p>
        <ol class="list-decimal list-inside text-left mt-2 bg-gray-100 p-4 rounded">
            <li>Go to your <a href="https://console.firebase.google.com/project/dashboard-animal-ff99d/storage/rules" target="_blank" class="text-blue-500 underline">Firebase Console Storage Rules</a>.</li>
            <li>Replace all the text in the editor with the rules below.</li>
            <li>Click <strong>Publish</strong>.</li>
        </ol>
        <pre class="bg-gray-800 text-white p-2 rounded mt-2 text-xs"><code>rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{userId}/{allPaths=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}</code></pre>
        <div class="flex justify-end mt-4">
            <button onclick="window.location.reload()" class="bg-blue-500 text-white px-4 py-2 rounded">I've Published Both Sets of Rules, Reload App</button>
        </div>
    `;
    modal.classList.add('show');
}

function handleFirestoreError(error, operation) {
    console.error(`Error during "${operation}":`, error);
    if (error.code === 'permission-denied') {
        showPermissionErrorModal();
    } else if (error.code === 'unavailable') {
        showAppAlert('Connection Error', 'Could not connect to the database. Please check your internet connection.');
    } else {
        showAppAlert('Error', `An unexpected error occurred during ${operation}. Check the console for details.`);
    }
}

function showLoading(show) {
    loadingOverlay.style.display = show ? 'flex' : 'none';
}

export { modal, closeModalBtn, modalHeader, modalBody, loadingOverlay, authContainer, dashboardContainer, errorContainer, authContent, authError, closeAppModal, showAppAlert, showPermissionErrorModal, handleFirestoreError, showLoading };
