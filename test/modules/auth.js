import { auth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from './db.js';
import state from './state.js';
import { authContainer, dashboardContainer, loadingOverlay, authContent, authError, showLoading } from './ui.js';
import { testStorageWriteRead } from './upload.js';

function renderLoginForm() {
    authContent.innerHTML = `
        <h2 class="text-2xl font-bold text-center mb-6">Login</h2>
        <form id="login-form" class="space-y-4">
            <input type="email" id="login-email" placeholder="Email" class="w-full px-4 py-2 border rounded-md" required>
            <input type="password" id="login-password" placeholder="Password" class="w-full px-4 py-2 border rounded-md" required>
            <button type="submit" class="w-full bg-blue-500 text-white py-2 rounded-md hover:bg-blue-600">Login</button>
        </form>
        <p class="text-center text-sm mt-4">Don't have an account? <a href="#" id="show-signup" class="text-blue-500">Sign up</a></p>
    `;
    document.getElementById('login-form').addEventListener('submit', handleLogin);
    document.getElementById('show-signup').addEventListener('click', (e) => { e.preventDefault(); renderSignupForm(); });
}

function renderSignupForm() {
    authContent.innerHTML = `
        <h2 class="text-2xl font-bold text-center mb-6">Sign Up</h2>
        <form id="signup-form" class="space-y-4">
            <input type="email" id="signup-email" placeholder="Email" class="w-full px-4 py-2 border rounded-md" required>
            <input type="password" id="signup-password" placeholder="Password" class="w-full px-4 py-2 border rounded-md" required>
            <button type="submit" class="w-full bg-green-500 text-white py-2 rounded-md hover:bg-green-600">Create Account</button>
        </form>
        <p class="text-center text-sm mt-4">Already have an account? <a href="#" id="show-login" class="text-blue-500">Login</a></p>
    `;
    document.getElementById('signup-form').addEventListener('submit', handleSignUp);
    document.getElementById('show-login').addEventListener('click', (e) => { e.preventDefault(); renderLoginForm(); });
}

function handleLogin(e) {
    e.preventDefault();
    authError.textContent = '';
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    signInWithEmailAndPassword(auth, email, password)
        .catch(error => { authError.textContent = error.message; });
}

function handleSignUp(e) {
    e.preventDefault();
    authError.textContent = '';
    const email = document.getElementById('signup-email').value;
    const password = document.getElementById('signup-password').value;
    createUserWithEmailAndPassword(auth, email, password)
        .catch(error => { authError.textContent = error.message; });
}

function handleLogout() {
    signOut(auth).catch(error => console.error("Logout Error:", error));
}

export function initAuth(callback) {
    onAuthStateChanged(auth, async (user) => {
        if (user) {
            state.userId = user.uid;
            authContainer.classList.add('hidden');
            dashboardContainer.classList.remove('hidden');
            showLoading(true);
            const storageOK = await testStorageWriteRead();
            if (storageOK) {
                callback();
            } else {
                showLoading(false);
            }
        } else {
            state.userId = null;
            state.permissionErrorShown = false;
            state.unsubscribeListeners.forEach(unsub => unsub());
            state.unsubscribeListeners = [];
            state.animals = []; state.stock = []; state.workers = []; state.vehicles = [];
            state.donations = []; state.monthlyCosts = []; state.monthlyPrograms = [];
            state.outbreaks = []; state.stockHistory = [];
            dashboardContainer.classList.add('hidden');
            authContainer.classList.remove('hidden');
            renderLoginForm();
            showLoading(false);
        }
    });
}

export { handleLogout };
