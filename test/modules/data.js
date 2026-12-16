import { db, doc, setDoc, collection, writeBatch, utils, writeFileXLSX, read } from './db.js';
import state from './state.js';
import { esc, today, fileToBase64, validateFileSize } from './utils.js';
import { showAppAlert, handleFirestoreError, showLoading } from './ui.js';
import { uploadFile } from './upload.js';

function displayDataTab() {
    const logoUrl = state.settings?.logoUrl || 'https://ebawbaw.lk/hakmana/assets/bawbaw-logo.jpg';
    document.getElementById('data').innerHTML = `
        <div class="space-y-6">
            <div class="bg-white rounded-lg shadow-md p-6">
                <h3 class="text-xl font-bold mb-4">App Customization</h3>
                <div class="flex items-center gap-6">
                    <img id="logoPreview" src="${esc(logoUrl)}" alt="App Logo" class="h-24 w-auto border p-1 rounded">
                    <div>
                        <label for="logoFile" class="bg-gray-500 hover:bg-gray-600 text-white font-bold py-2 px-4 rounded-lg cursor-pointer">Upload New Logo</label>
                        <input type="file" id="logoFile" accept="image/*" onchange="window.uploadLogo(event)" class="hidden">
                        <p class="text-xs text-gray-500 mt-2">Recommended: transparent PNG, approx 200px wide.</p>
                    </div>
                </div>
            </div>
            <div class="bg-white rounded-lg shadow-md p-6">
                <h3 class="text-xl font-bold mb-4">Backup & Data Management</h3>
                <div class="flex flex-wrap gap-4">
                    <button onclick="window.exportData()" class="bg-blue-500 hover:bg-blue-600 text-white font-bold py-2 px-4 rounded-lg">Export All Data (.xlsx)</button>
                    <label for="importFile" class="bg-gray-500 hover:bg-gray-600 text-white font-bold py-2 px-4 rounded-lg cursor-pointer">Import Data (.xlsx)</label>
                    <input type="file" id="importFile" accept=".xlsx" onchange="window.importData(event)" class="hidden">
                </div>
            </div>
        </div>`;
}

window.uploadLogo = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (!validateFileSize(file, 2)) return;
    showLoading(true);
    try {
        const base64 = await fileToBase64(file);
        const ext = file.name.split('.').pop() || 'png';
        const url = await uploadFile(base64, `app/logo.${ext}`);
        if (url) {
            const settingsRef = doc(db, "users", state.userId, "settings", "app");
            await setDoc(settingsRef, { logoUrl: url }, { merge: true });
            showAppAlert('Success', 'Logo updated successfully. It will be visible on next refresh.');
            document.getElementById('logoPreview').src = url;
        }
    } catch (e) {
        console.error('Logo upload failed:', e);
        handleFirestoreError(e, 'uploading logo');
    } finally {
        showLoading(false);
    }
};

window.exportData = async () => {
    const workbook = utils.book_new();
    const collectionsDataMap = {
        'animals': state.animals, 'stock': state.stock, 'hr': state.workers, 'vehicles': state.vehicles,
        'donations': state.donations, 'costs': state.monthlyCosts, 'programs': state.monthlyPrograms,
        'outbreaks': state.outbreaks, 'stockHistory': state.stockHistory
    };
    for (const [name, dataArray] of Object.entries(collectionsDataMap)) {
        if (Array.isArray(dataArray) && dataArray.length > 0) {
            const flattened = dataArray.map(d => {
                const out = {};
                Object.keys(d).forEach(k => {
                    const v = d[k];
                    out[k] = (typeof v === 'object' && v !== null) ? JSON.stringify(v) : v;
                });
                return out;
            });
            const ws = utils.json_to_sheet(flattened);
            utils.book_append_sheet(workbook, ws, name);
        }
    }
    writeFileXLSX(workbook, `BawBaw_Data_Backup_${today()}.xlsx`);
};

window.importData = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
        const workbook = read(new Uint8Array(e.target.result), { type: 'array' });
        const batch = writeBatch(db);
        for (const sheetName of workbook.SheetNames) {
            const collectionPath = `users/${state.userId}/${sheetName}`;
            const jsonData = utils.sheet_to_json(workbook.Sheets[sheetName]);
            for (const item of jsonData) {
                const sanitized = {};
                for (const key in item) {
                    try { sanitized[key] = JSON.parse(item[key]); } catch { sanitized[key] = item[key]; }
                }
                const id = sanitized.id || undefined;
                const docRef = id ? doc(collection(db, collectionPath), id) : doc(collection(db, collectionPath));
                batch.set(docRef, sanitized, { merge: true });
            }
        }
        await batch.commit();
        showAppAlert("Success", "Data import complete!");
    };
    reader.readAsArrayBuffer(file);
};

export { displayDataTab };
