import { ref, uploadString, getDownloadURL, storage } from './db.js';
import state from './state.js';

async function uploadFile(fileData, path, contentType) {
    try {
        if (!fileData || !fileData.startsWith('data:')) return null;
        if (!state.userId) throw new Error('Not signed in.');
        const storageRef = ref(storage, `users/${state.userId}/${path}`);
        await uploadString(storageRef, fileData, 'data_url', contentType ? { contentType } : undefined);
        return await getDownloadURL(storageRef);
    } catch (error) {
        console.error("Upload Error:", error);
        const { showAppAlert } = await import('./ui.js');
        if (error?.code?.startsWith?.('storage/')) {
            if (error.code === 'storage/unauthorized') {
                showAppAlert('Storage Permission Denied', 'Storage rules are blocking uploads. Publish rules that allow signed-in users to write under /users/{uid}/... and try again.');
            } else if (error.code === 'storage/canceled') {
                showAppAlert('Upload Canceled', 'The file upload was canceled.');
            } else {
                showAppAlert('Storage Error', `Upload failed: ${error.code}`);
            }
        } else {
            showAppAlert('Error', `Unexpected upload error: ${error && error.message ? error.message : error}`);
        }
        throw error;
    }
}

async function testStorageWriteRead() {
    try {
        if (!state.userId) return false;
        const { withTimeout } = await import('./utils.js');
        const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAqMBqg6qN3QAAAAASUVORK5CYII=';
        const path = `__selftest__/ping_${Date.now()}.png`;
        const storageRef = ref(storage, `users/${state.userId}/${path}`);
        await withTimeout(uploadString(storageRef, tinyPng, 'data_url'), 60000, 'Storage write test');
        await withTimeout(getDownloadURL(storageRef), 60000, 'Storage read test');
        console.info('Storage self-test OK');
        return true;
    } catch (e) {
        console.error('Storage self-test failed:', e);
        const { showAppAlert, showPermissionErrorModal } = await import('./ui.js');
        const code = e?.code || '';
        if (code === 'storage/unauthorized' || code === 'permission-denied') {
            showPermissionErrorModal();
        } else if (code === 'storage/retry-limit-exceeded' || e.message.includes('timed out')) {
            showAppAlert('Network Connection Timed Out', 'Could not connect to Firebase Storage. This is usually due to a network issue, an ad-blocker, or because the Storage service has not been fully enabled in your Firebase project console. Please check your connection and Firebase settings.');
        } else {
            showAppAlert('Storage Configuration Error', `A problem with your Firebase Storage setup was detected: ${code || e.message}`);
        }
        return false;
    }
}

export { uploadFile, testStorageWriteRead };
