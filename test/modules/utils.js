const esc = (s) => String(s ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

const withTimeout = (promise, ms, label = 'operation') =>
    Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms))
    ]);

const LOW_STOCK_THRESHOLD = 20;
const MAX_FILE_SIZE_MB = 4;

const today = () => new Date().toISOString().slice(0, 10);

const getStatusColor = (status) => ({
    'Sanctuary': 'bg-green-100 text-green-800',
    'Hospitalized': 'bg-orange-100 text-orange-800',
    'OPD': 'bg-purple-100 text-purple-800',
    'Rehomed': 'bg-blue-100 text-blue-800',
    'Deceased': 'bg-red-100 text-red-800',
    'Operational': 'bg-green-100 text-green-800',
    'Needs Repair': 'bg-yellow-100 text-yellow-800',
    'Active': 'bg-green-100 text-green-800',
    'On Leave': 'bg-yellow-100 text-yellow-800',
    'Isolation Area': 'bg-yellow-100 text-yellow-800',
}[status] || 'bg-gray-100 text-gray-800');

const getOutbreakStatusColor = (status) => ({
    'Active': 'bg-red-100 text-red-800',
    'Contained': 'bg-orange-100 text-orange-800',
    'Resolved': 'bg-green-100 text-green-800'
}[status] || 'bg-gray-100 text-gray-800');

const getDateStatus = (dateStr) => {
    if (!dateStr) return '';
    const todayDate = new Date();
    const renewalDate = new Date(dateStr);
    todayDate.setHours(0, 0, 0, 0);
    renewalDate.setHours(0, 0, 0, 0);
    const diffTime = renewalDate - todayDate;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    if (diffDays < 0) return 'bg-red-200 text-red-800';
    if (diffDays <= 30) return 'bg-yellow-200 text-yellow-800';
    return 'bg-green-100 text-green-800';
};

function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = error => reject(error);
        reader.readAsDataURL(file);
    });
}

function validateFileSize(file, maxMB = MAX_FILE_SIZE_MB) {
    const ok = file && file.size <= maxMB * 1024 * 1024;
    if (!ok) {
        import('./ui.js').then(m => m.showAppAlert('File Too Large', `Please select a file \u2264 ${maxMB} MB.`));
    }
    return ok;
}

function isValidDate(dateStr) {
    return dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) && !isNaN(new Date(dateStr).getTime());
}

function isFutureDate(dateStr) {
    if (!isValidDate(dateStr)) return false;
    const todayDate = new Date(new Date().toDateString());
    return new Date(dateStr) > todayDate;
}

function validateDateRange(dateStr, label = 'Date') {
    if (!isValidDate(dateStr)) return `${label} is not a valid date.`;
    if (isFutureDate(dateStr)) return `${label} cannot be in the future.`;
    return null;
}

export { esc, debounce, withTimeout, LOW_STOCK_THRESHOLD, MAX_FILE_SIZE_MB, today, getStatusColor, getOutbreakStatusColor, getDateStatus, fileToBase64, validateFileSize, isValidDate, isFutureDate, validateDateRange };

