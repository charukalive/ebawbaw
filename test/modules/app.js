import { db, collection, onSnapshot, addDoc, doc, updateDoc, setDoc, getDoc } from './db.js';
import state from './state.js';
import { esc, LOW_STOCK_THRESHOLD, today, getStatusColor, getOutbreakStatusColor, getDateStatus } from './utils.js';
import { modal, closeModalBtn, loadingOverlay, handleFirestoreError } from './ui.js';
import { initAuth, handleLogout } from './auth.js';
import { setupAnimalDashboard, renderAnimalGrid } from './animals.js';
import { renderOutbreakTicker } from './outbreaks.js';
import { displayReportingTab } from './reports.js';
import { displayTreatmentsTab } from './treatments.js';
import { displayActivityLogTab } from './activitylog.js';
import { displayDataTab } from './data.js';
import { updateNotifications } from './notifications.js';
import { getHRFormFields } from './hr.js';

function applyStoredLogo() {
    const storedLogoUrl = localStorage.getItem('appLogoUrl');
    if (storedLogoUrl) {
        document.querySelectorAll('img[alt="Baw Baw Logo"], img[alt="Baw Baw Animal Welfare Logo"]').forEach(img => {
            img.src = storedLogoUrl;
        });
    }
}
applyStoredLogo();

function updateNavCounts() {
    const animalCount = state.animals.filter(a => a.status !== 'deleted').length;
    document.getElementById('animal-count').textContent = animalCount;
    document.getElementById('stock-count').textContent = state.stock.length;
    document.getElementById('hr-count').textContent = state.workers.length;
    const vehicleCount = state.vehicles.filter(v => v.type === 'Vehicle').length;
    const machineCount = state.vehicles.filter(v => v.type === 'Machine').length;
    document.getElementById('vehicle-count').textContent = `${vehicleCount}V / ${machineCount}M`;
}

function updateAppLogo() {
    const logoUrl = state.settings?.logoUrl;
    if (logoUrl) {
        document.querySelectorAll('img[alt="Baw Baw Logo"], img[alt="Baw Baw Animal Welfare Logo"]').forEach(img => {
            img.src = logoUrl;
        });
        localStorage.setItem('appLogoUrl', logoUrl);
    }
}

function createModule(config) {
    config.data = [];
    state.modules[config.id] = config;
    const container = document.getElementById(config.id);
    if (!state.userId) return;
    const collectionPath = `users/${state.userId}/${config.id}`;

    config.display = () => {
        if (!container) return;
        let extraButtons = '';
        if (config.id === 'vehicles') {
            extraButtons = `<button onclick="window.openAddVehicleActivityModal()" class="bg-green-500 hover:bg-green-600 text-white font-bold py-2 px-4 rounded-lg">Add Activity</button>`;
        }
        container.innerHTML = `
            <div class="flex justify-between items-center mb-4 flex-wrap gap-2">
                <h2 class="text-2xl font-bold text-gray-800">${esc(config.title)}</h2>
                <div class="flex gap-2">
                    ${extraButtons}
                    <button onclick="window.openAddEditModal('${config.id}')" class="bg-blue-500 hover:bg-blue-600 text-white font-bold py-2 px-4 rounded-lg">Add ${esc(config.itemName)}</button>
                </div>
            </div>
            <div class="overflow-x-auto">${config.render(config.data)}</div>
        `;
    };

    const unsubscribe = onSnapshot(collection(db, collectionPath), (snapshot) => {
        const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        if (config.id === 'stock') { state.stock = data; window.stock = data; updateNavCounts(); }
        else if (config.id === 'hr') { state.workers = data; window.workers = data; updateNavCounts(); }
        else if (config.id === 'vehicles') { state.vehicles = data; window.vehicles = data; updateNavCounts(); }
        else if (config.id === 'donations') { state.donations = data; window.donations = data; }
        else if (config.id === 'costs') { state.monthlyCosts = data; window.monthlyCosts = data; }
        else if (config.id === 'programs') { state.monthlyPrograms = data; window.monthlyPrograms = data; }
        else if (config.id === 'outbreaks') { state.outbreaks = data; window.outbreaks = data; renderOutbreakTicker(); }
        config.data = data;
        if (document.getElementById(config.id)?.classList.contains('active')) {
            config.display();
        }
    }, (error) => handleFirestoreError(error, config.id));
    state.unsubscribeListeners.push(unsubscribe);
}

window.openAddEditModal = (moduleId, itemId = null) => {
    if (moduleId === 'animals') return window.openAddEditAnimalModal(itemId);
    const config = state.modules[moduleId];
    if (!config) return;
    const item = itemId ? config.data.find(i => i.id === itemId) : {};
    const isEdit = itemId !== null;

    let actionPanelHtml = '';
    if (moduleId === 'stock' && isEdit) {
        actionPanelHtml = `
            <div class="md:col-span-2 border-t pt-4 mt-4">
                <h3 class="text-lg font-semibold mb-2">Perform Action</h3>
                <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div><label class="block">Action Type</label>
                        <select id="stockActionType" class="w-full p-2 border rounded mt-1">
                            <option value="consume">Consume</option>
                            <option value="dispose">Dispose</option>
                            <option value="donate">Donate</option>
                        </select>
                    </div>
                    <div><label class="block">Quantity</label><input type="number" id="stockActionQuantity" class="w-full p-2 border rounded mt-1" min="1"></div>
                    <div><label class="block">Reason/Note</label><input type="text" id="stockActionReason" class="w-full p-2 border rounded mt-1"></div>
                </div>
                <div class="flex justify-between mt-4">
                    <button type="button" class="bg-red-600 text-white px-4 py-2 rounded hover:bg-red-700" onclick="window.confirmDeleteItem('stock','${itemId}')">Delete Item</button>
                    <button type="button" id="performStockActionBtn" class="bg-purple-500 text-white px-4 py-2 rounded hover:bg-purple-600">Perform Action</button>
                </div>
            </div>`;
    }

    const deleteInline = isEdit && moduleId !== 'stock'
        ? `<button type="button" class="bg-red-600 text-white px-4 py-2 rounded hover:bg-red-700" onclick="window.confirmDeleteItem('${moduleId}','${itemId}')">Delete</button>`
        : '';

    const modalHeader = document.getElementById('modalHeader');
    const modalBody = document.getElementById('modalBody');
    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-gray-800">${isEdit ? 'Edit / Action' : 'Add'} ${esc(config.itemName)}</h2>`;
    modalBody.innerHTML = `<form id="${config.id}Form" class="space-y-4 text-sm">${config.formFields(item)}
        <div class="md:col-span-2 flex justify-between pt-4">
            <div>${deleteInline}</div>
            <button type="button" onclick="window.saveItem('${config.id}', '${itemId || ''}')" class="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600">Save Details</button>
        </div>
        ${actionPanelHtml}
    </form>`;

    if (moduleId === 'stock' && isEdit) {
        const qtyEl = document.getElementById('stockActionQuantity');
        if (qtyEl) qtyEl.max = String(item.quantity || 0);
        const btn = document.getElementById('performStockActionBtn');
        btn?.addEventListener('click', () => window.handleStockActionFromEdit(itemId));
    } else if (moduleId === 'programs') {
        const form = document.getElementById('programsForm');
        const typeSelector = form.querySelector('select[name="programType"]');
        const sterilizationDiv = form.querySelector('#sterilization-fields');
        const awarenessDiv = form.querySelector('#awareness-fields');
        if (typeSelector && sterilizationDiv && awarenessDiv) {
            const toggleProgramFields = () => {
                if (typeSelector.value === 'Sterilization/Vaccination') {
                    sterilizationDiv.style.display = 'grid';
                    awarenessDiv.style.display = 'none';
                } else {
                    sterilizationDiv.style.display = 'none';
                    awarenessDiv.style.display = 'grid';
                }
            };
            typeSelector.addEventListener('change', toggleProgramFields);
            toggleProgramFields();

            const inputs = sterilizationDiv.querySelectorAll('input[type="number"]');
            const totalSterilizationsEl = document.getElementById('totalSterilizations');
            const totalCostEl = document.getElementById('totalCost');
            const costPerSterilizationEl = document.getElementById('costPerSterilization');
            if (totalSterilizationsEl && totalCostEl && costPerSterilizationEl) {
                const calculateTotals = () => {
                    const dogsPets = Number(form.querySelector('[name="dogsPets"]').value) || 0;
                    const catsPets = Number(form.querySelector('[name="catsPets"]').value) || 0;
                    const dogsStray = Number(form.querySelector('[name="dogsStray"]').value) || 0;
                    const catsStray = Number(form.querySelector('[name="catsStray"]').value) || 0;
                    totalSterilizationsEl.value = dogsPets + catsPets + dogsStray + catsStray;
                    const vetCost = Number(form.querySelector('[name="vetCost"]').value) || 0;
                    const catcherCost = Number(form.querySelector('[name="catcherCost"]').value) || 0;
                    const logisticsCost = Number(form.querySelector('[name="logisticsCost"]').value) || 0;
                    const totalCost = vetCost + catcherCost + logisticsCost;
                    totalCostEl.value = totalCost.toFixed(2);
                    const total = Number(totalSterilizationsEl.value);
                    costPerSterilizationEl.value = total > 0 ? (totalCost / total).toFixed(2) : '0.00';
                };
                inputs.forEach(input => input.addEventListener('input', calculateTotals));
                calculateTotals();
            }
        }
    }
    document.getElementById('appModal').classList.add('show');
};

window.saveItem = async (moduleId, itemId) => {
    if (!state.userId) {
        const { showAppAlert } = await import('./ui.js');
        return showAppAlert('Error', 'You must be logged in to save data.');
    }
    const config = state.modules[moduleId];
    if (!config) return;
    const form = document.getElementById(`${config.id}Form`);
    const formData = {};
    new FormData(form).forEach((value, key) => formData[key] = value);

    const numericFields = ['quantity', 'cost', 'amount', 'mileage', 'totalFuelCost', 'leaveDays', 'yearOfManufacture'];
    numericFields.forEach(field => {
        if (field in formData) {
            const n = Number(formData[field]);
            formData[field] = Number.isFinite(n) && n >= 0 ? n : 0;
        }
    });

    const collectionPath = `users/${state.userId}/${moduleId}`;
    try {
        if (itemId) {
            await updateDoc(doc(db, collectionPath, itemId), formData);
        } else {
            if (moduleId === 'vehicles') formData.activityLog = [];
            await addDoc(collection(db, collectionPath), formData);
        }
        document.getElementById('appModal').classList.remove('show');
    } catch (e) {
        console.error("Error saving document: ", e);
        handleFirestoreError(e, `saving ${moduleId}`);
    }
};

function initDashboard() {
    if (!state.userId) return;
    state.unsubscribeListeners.forEach(unsub => unsub());
    state.unsubscribeListeners = [];

    setupAnimalDashboard();

    const settingsRef = doc(db, "users", state.userId, "settings", "app");
    const settingsUnsubscribe = onSnapshot(settingsRef, (doc) => {
        if (doc.exists()) {
            state.settings = doc.data();
            window.appSettings = doc.data();
            updateAppLogo();
        }
    }, (error) => console.warn("Could not load app settings:", error));
    state.unsubscribeListeners.push(settingsUnsubscribe);

    const moduleConfigs = [
        {
            id: 'stock', title: 'Stock Management', itemName: 'Item',
            render: (data) => `<table class="min-w-full bg-white text-sm"><thead class="bg-gray-200"><tr>${['Item', 'Supplier', 'Expiry', 'Quantity', 'Actions'].map(h => `<th class="py-2 px-3 text-left">${h}</th>`).join('')}</tr></thead><tbody>${(data || []).map(item => `<tr class="border-b"><td class="py-2 px-3"><button class="text-blue-600 hover:underline" onclick="window.openStockHistoryModal('${item.id}')">${esc(item.name)}</button></td><td class="py-2 px-3">${esc(item.supplier)}</td><td class="py-2 px-3">${esc(item.expiry)}</td><td class="py-2 px-3 ${(Number(item.quantity) || 0) < LOW_STOCK_THRESHOLD ? 'low-stock' : ''}">${esc(item.quantity)} ${esc(item.unit)}</td><td class="py-2 px-3"><button onclick="window.openAddEditModal('stock', '${item.id}')" class="bg-yellow-500 text-white px-2 py-1 rounded hover:bg-yellow-600">Edit / Action</button></td></tr>`).join('')}</tbody></table>`,
            formFields: (item) => [
                `<div><label class="block">Item Name</label><input name="name" class="w-full p-2 border rounded" value="${esc(item.name || '')}"></div>`,
                `<div><label class="block">Supplier</label><input name="supplier" class="w-full p-2 border rounded" value="${esc(item.supplier || '')}"></div>`,
                `<div><label class="block">Batch</label><input name="batch" class="w-full p-2 border rounded" value="${esc(item.batch || '')}"></div>`,
                `<div><label class="block">Expiry</label><input name="expiry" type="date" class="w-full p-2 border rounded" value="${item.expiry || ''}"></div>`,
                `<div><label class="block">Cost</label><input name="cost" type="number" class="w-full p-2 border rounded" value="${item.cost || ''}"></div>`,
                `<div><label class="block">Quantity</label><input name="quantity" type="number" class="w-full p-2 border rounded" value="${item.quantity || ''}"></div>`,
                `<div><label class="block">Unit</label><input name="unit" class="w-full p-2 border rounded" value="${esc(item.unit || '')}"></div>`
            ].join('')
        },
        {
            id: 'hr', title: 'Worker Details', itemName: 'Worker',
            render: (data) => `<table class="min-w-full bg-white"><thead class="bg-gray-200"><tr>${['Name', 'Role', 'Status', 'Contact', 'Actions'].map(h => `<th class="py-2 px-4 text-left">${h}</th>`).join('')}</tr></thead><tbody>${(data || []).map(w => `<tr class="border-b"><td class="py-2 px-4">${esc(w.name)}</td><td class="py-2 px-4">${esc(w.role)}</td><td class="py-2 px-4"><span class="px-2 py-1 text-xs rounded-full ${getStatusColor(w.status)}">${esc(w.status)}</span></td><td class="py-2 px-4">${esc(w.contact)}</td><td class="py-2 px-4"><button onclick="window.openAddEditModal('hr', '${w.id}')" class="bg-yellow-500 text-white px-2 py-1 rounded text-xs hover:bg-yellow-600">Edit</button></td></tr>`).join('')}</tbody></table>`,
            formFields: (item) => getHRFormFields(item)
        },
        {
            id: 'vehicles', title: 'Vehicle & Machine Details', itemName: 'Asset',
            render: (data) => `<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">${(data || []).map(v => `<div class="bg-white rounded-lg shadow-md p-4 flex flex-col justify-between"><div><div class="flex justify-between items-start"><h3 class="text-xl font-bold text-gray-800">${esc(v.name)} <span class="text-sm font-normal text-gray-500">(${esc(v.registrationNumber)})</span></h3><button onclick="window.openAddEditModal('vehicles', '${v.id}')" class="bg-yellow-500 text-white px-2 py-1 rounded text-xs hover:bg-yellow-600">Edit</button></div><div class="text-sm space-y-2 mt-2"><p><strong>Status:</strong> <span class="px-2 py-1 text-xs rounded-full ${getStatusColor(v.status)}">${esc(v.status)}</span></p><p><strong>Mileage:</strong> ${esc(v.mileage || 0)} km</p><p><strong>Fuel Cost:</strong> Rs. ${esc(v.totalFuelCost || 0)}</p><div class="border-t pt-2 mt-2 space-y-1"><p class="flex justify-between items-center"><span class="font-semibold">License:</span> <span class="text-xs font-mono p-1 rounded ${getDateStatus(v.revenueLicenseNextDate)}">${v.revenueLicenseNextDate || 'N/A'}</span></p><p class="flex justify-between items-center"><span class="font-semibold">Eco Test:</span> <span class="text-xs font-mono p-1 rounded ${getDateStatus(v.ecoTestNextDate)}">${v.ecoTestNextDate || 'N/A'}</span></p><p class="flex justify-between items-center"><span class="font-semibold">Insurance:</span> <span class="text-xs font-mono p-1 rounded ${getDateStatus(v.insuranceNextDate)}">${v.insuranceNextDate || 'N/A'}</span></p></div></div></div><div class="mt-4"><button onclick="window.openVehicleLogModal('${v.id}')" class="w-full bg-gray-200 text-gray-700 px-3 py-1 rounded text-sm hover:bg-gray-300">View Activity Log</button></div></div>`).join('')}</div>`,
            formFields: (item) => `
                <fieldset class="md:col-span-2 border p-4 rounded-lg"><legend class="font-bold px-2">Vehicle Information</legend>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div><label class="font-semibold">Name</label><input name="name" class="w-full p-2 border rounded mt-1" value="${esc(item.name || '')}"></div>
                        <div><label class="font-semibold">Model</label><input name="model" class="w-full p-2 border rounded mt-1" value="${esc(item.model || '')}"></div>
                        <div><label class="font-semibold">Registration Number</label><input name="registrationNumber" class="w-full p-2 border rounded mt-1" value="${esc(item.registrationNumber || '')}"></div>
                        <div><label class="font-semibold">Year of Manufacture</label><input name="yearOfManufacture" type="number" class="w-full p-2 border rounded mt-1" value="${item.yearOfManufacture || ''}"></div>
                        <div><label class="font-semibold">Fuel Type</label><select name="fuelType" class="w-full p-2 border rounded mt-1"><option ${item.fuelType === 'Petrol' ? 'selected' : ''}>Petrol</option><option ${item.fuelType === 'Diesel' ? 'selected' : ''}>Diesel</option><option ${item.fuelType === 'Electric' ? 'selected' : ''}>Electric</option></select></div>
                        <div><label class="font-semibold">Type</label><select name="type" class="w-full p-2 border rounded mt-1"><option ${item.type === 'Vehicle' ? 'selected' : ''}>Vehicle</option><option ${item.type === 'Machine' ? 'selected' : ''}>Machine</option></select></div>
                        <div><label class="font-semibold">Tyre Size (Front)</label><input name="tyreSizeFront" class="w-full p-2 border rounded mt-1" value="${esc(item.tyreSizeFront || '')}"></div>
                        <div><label class="font-semibold">Tyre Size (Rear)</label><input name="tyreSizeRear" class="w-full p-2 border rounded mt-1" value="${esc(item.tyreSizeRear || '')}"></div>
                        <div><label class="font-semibold">Status</label><select name="status" class="w-full p-2 border rounded mt-1"><option ${item.status === 'Operational' ? 'selected' : ''}>Operational</option><option ${item.status === 'Needs Repair' ? 'selected' : ''}>Needs Repair</option></select></div>
                    </div>
                </fieldset>
                <fieldset class="md:col-span-2 border p-4 rounded-lg"><legend class="font-bold px-2">Renewal Documents</legend>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div><label class="font-semibold">Revenue License Next Date</label><input name="revenueLicenseNextDate" type="date" class="w-full p-2 border rounded mt-1" value="${item.revenueLicenseNextDate || ''}"></div>
                        <div><label class="font-semibold">Eco Test Next Date</label><input name="ecoTestNextDate" type="date" class="w-full p-2 border rounded mt-1" value="${item.ecoTestNextDate || ''}"></div>
                        <div><label class="font-semibold">Insurance Provider</label><input name="insuranceProvider" class="w-full p-2 border rounded mt-1" value="${esc(item.insuranceProvider || '')}"></div>
                        <div><label class="font-semibold">Insurance Next Date</label><input name="insuranceNextDate" type="date" class="w-full p-2 border rounded mt-1" value="${item.insuranceNextDate || ''}"></div>
                    </div>
                </fieldset>`
        },
        {
            id: 'donations', title: 'Donations', itemName: 'Donation',
            render: (data) => `<table class="min-w-full bg-white text-sm"><thead class="bg-gray-200"><tr>${['Date', 'Donor', 'Type', 'Amount (LKR)', 'Details', 'Actions'].map(h => `<th class="py-2 px-3 text-left">${h}</th>`).join('')}</tr></thead><tbody>${(data || []).map(d => `<tr><td class="py-2 px-3">${esc(d.date)}</td><td class="py-2 px-3">${esc(d.donor)}</td><td class="py-2 px-3">${esc(d.type)}</td><td class="py-2 px-3">${esc(d.amount)}</td><td class="py-2 px-3">${esc(d.details)}</td><td class="py-2 px-3"><button onclick="window.openAddEditModal('donations', '${d.id}')" class="bg-yellow-500 text-white px-2 py-1 rounded hover:bg-yellow-600">Edit</button></td></tr>`).join('')}</tbody></table>`,
            formFields: (item) => `<div class="grid grid-cols-1 md:grid-cols-2 gap-4"><div><label>Date</label><input name="date" type="date" class="w-full p-2 border" value="${item.date || today()}"></div><div><label>Donor</label><input name="donor" class="w-full p-2 border" value="${esc(item.donor || '')}"></div><div><label>Type</label><select name="type" class="w-full p-2 border"><option ${item.type === 'Monetary' ? 'selected' : ''}>Monetary</option><option ${item.type === 'In-Kind' ? 'selected' : ''}>In-Kind</option></select></div><div><label>Amount/Value</label><input name="amount" type="number" class="w-full p-2 border" value="${item.amount || ''}"></div><div class="md:col-span-2"><label>Details</label><input name="details" class="w-full p-2 border" value="${esc(item.details || '')}"></div></div>`
        },
        {
            id: 'costs', title: 'Monthly Costs', itemName: 'Cost',
            render: (data) => `<table class="min-w-full bg-white text-sm"><thead class="bg-gray-200"><tr>${['Date Range', 'Category', 'Item', 'Amount (LKR)', 'Actions'].map(h => `<th class="py-2 px-3 text-left">${h}</th>`).join('')}</tr></thead><tbody>${(data || []).map(c => `<tr><td class="py-2 px-3">${esc(c.date)}${c.dateEnd ? ` to ${esc(c.dateEnd)}` : ''}</td><td class="py-2 px-3">${esc(c.category)}</td><td class="py-2 px-3">${esc(c.item)}</td><td class="py-2 px-3">${esc(c.amount)}</td><td class="py-2 px-3"><button onclick="window.openAddEditModal('costs', '${c.id}')" class="bg-yellow-500 text-white px-2 py-1 rounded hover:bg-yellow-600">Edit</button></td></tr>`).join('')}</tbody></table>`,
            formFields: (item) => `<div class="grid grid-cols-1 md:grid-cols-2 gap-4"><div><label>Date From</label><input name="date" type="date" class="w-full p-2 border" value="${item.date || today()}"></div><div><label>Date To (optional)</label><input name="dateEnd" type="date" class="w-full p-2 border" value="${item.dateEnd || ''}"></div><div><label>Category</label><select name="category" class="w-full p-2 border">${['Vet bills', 'Construction', 'Staff expenses (food, phone cards etc.)', 'Vehicle Maintenance', 'Transport', 'Staff Salary (sanctuary)', 'Utilities (Electricity/Water/Internet)', 'Food', 'Medicine', 'Building Maintenance', 'Goods', 'Equipments', 'volunteer expenses', 'Other'].map(cat => `<option ${item.category === cat ? 'selected' : ''}>${cat}</option>`).join('')}</select></div><div><label>Item/Description</label><input name="item" class="w-full p-2 border" value="${esc(item.item || '')}"></div><div class="md:col-span-2"><label>Amount</label><input name="amount" type="number" class="w-full p-2 border" value="${item.amount || ''}"></div></div>`
        },
        {
            id: 'programs', title: 'Monthly Programs', itemName: 'Program',
            render: (data) => {
                const sterilizationPrograms = data.filter(p => p.programType === 'Sterilization/Vaccination').map(p => `
                    <div class="bg-gray-50 p-4 rounded-lg">
                        <h4 class="font-bold">${esc(p.areaName)} - ${esc(p.date)}</h4>
                        <p>Total Sterilizations: ${p.totalSterilizations || 0} | Total Cost: Rs. ${p.totalCost || '0.00'}</p>
                        <button onclick="window.openAddEditModal('programs', '${p.id}')" class="text-blue-500 text-sm">View/Edit</button>
                    </div>`).join('');
                const awarenessPrograms = data.filter(p => p.programType === 'Education/Awareness').map(p => `
                    <div class="bg-gray-50 p-4 rounded-lg">
                        <h4 class="font-bold">${esc(p.location)} - ${esc(p.awarenessDate)}</h4>
                        <p>Participants: ${p.participants || 0} | Type: ${p.audienceType || 'N/A'}</p>
                        <button onclick="window.openAddEditModal('programs', '${p.id}')" class="text-blue-500 text-sm">View/Edit</button>
                    </div>`).join('');
                return `<div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div><h3 class="text-xl font-semibold mb-2">Sterilization/Vaccination</h3><div class="space-y-4">${sterilizationPrograms || '<p>No programs recorded.</p>'}</div></div>
                    <div><h3 class="text-xl font-semibold mb-2">Education & Awareness</h3><div class="space-y-4">${awarenessPrograms || '<p>No programs recorded.</p>'}</div></div>
                </div>`;
            },
            formFields: (item) => {
                return `
                    <div><label>Program Type</label><select name="programType" class="w-full p-2 border"><option ${item.programType === 'Sterilization/Vaccination' ? 'selected' : ''}>Sterilization/Vaccination</option><option ${item.programType === 'Education/Awareness' ? 'selected' : ''}>Education/Awareness</option></select></div>
                    <div id="sterilization-fields" class="grid grid-cols-1 md:grid-cols-2 gap-4 border p-4 rounded">
                        <div><label>Date(s)</label><input name="date" type="text" class="w-full p-2 border" value="${item.date || today()}"></div>
                        <div><label>Area Name</label><input name="areaName" class="w-full p-2 border" value="${esc(item.areaName || '')}"></div>
                        <div><label>Dogs (Pets)</label><input name="dogsPets" type="number" class="w-full p-2 border" value="${item.dogsPets || 0}"></div>
                        <div><label>Cats (Pets)</label><input name="catsPets" type="number" class="w-full p-2 border" value="${item.catsPets || 0}"></div>
                        <div><label>Dogs (Stray)</label><input name="dogsStray" type="number" class="w-full p-2 border" value="${item.dogsStray || 0}"></div>
                        <div><label>Cats (Stray)</label><input name="catsStray" type="number" class="w-full p-2 border" value="${item.catsStray || 0}"></div>
                        <div><label>Rabies Vaccinations</label><input name="rabiesVaccinations" type="number" class="w-full p-2 border" value="${item.rabiesVaccinations || 0}"></div>
                        <div><label>Parvo Vaccinations</label><input name="parvoVaccinations" type="number" class="w-full p-2 border" value="${item.parvoVaccinations || 0}"></div>
                        <div><label>Vet Cost (LKR)</label><input name="vetCost" type="number" class="w-full p-2 border" value="${item.vetCost || 0}"></div>
                        <div><label>Dog Catcher Cost (LKR)</label><input name="catcherCost" type="number" class="w-full p-2 border" value="${item.catcherCost || 0}"></div>
                        <div><label>Logistics Cost (LKR)</label><input name="logisticsCost" type="number" class="w-full p-2 border" value="${item.logisticsCost || 0}"></div>
                        <hr class="md:col-span-2">
                        <div><label class="font-bold">Total Sterilizations</label><input id="totalSterilizations" name="totalSterilizations" type="number" class="w-full p-2 border bg-gray-100" value="${item.totalSterilizations || 0}" readonly></div>
                        <div><label class="font-bold">Total Cost</label><input id="totalCost" name="totalCost" type="text" class="w-full p-2 border bg-gray-100" value="${item.totalCost || '0.00'}" readonly></div>
                        <div class="md:col-span-2"><label class="font-bold">Cost per Sterilization</label><input id="costPerSterilization" name="costPerSterilization" type="text" class="w-full p-2 border bg-gray-100" value="${item.costPerSterilization || '0.00'}" readonly></div>
                    </div>
                    <div id="awareness-fields" class="grid grid-cols-1 md:grid-cols-2 gap-4 border p-4 rounded" style="display:none;">
                        <div><label>Date</label><input name="awarenessDate" class="w-full p-2 border" value="${item.awarenessDate || today()}"></div>
                        <div><label>Program Type</label><select name="awarenessType" class="w-full p-2 border"><option>School</option><option>University</option><option>Community</option></select></div>
                        <div class="md:col-span-2"><label>Location/Institution</label><input name="location" class="w-full p-2 border" value="${esc(item.location || '')}"></div>
                        <div><label>Facilitator</label><input name="facilitator" class="w-full p-2 border" value="${esc(item.facilitator || '')}"></div>
                        <div><label>Participants</label><input name="participants" type="number" class="w-full p-2 border" value="${item.participants || 0}"></div>
                        <div><label>Audience Type</label><input name="audienceType" class="w-full p-2 border" value="${esc(item.audienceType || '')}"></div>
                        <div class="md:col-span-2"><label>Topics Covered</label><input name="topics" class="w-full p-2 border" value="${esc(item.topics || '')}"></div>
                        <div class="md:col-span-2"><label>Activities</label><input name="activities" class="w-full p-2 border" value="${esc(item.activities || '')}"></div>
                        <div class="md:col-span-2"><label>Remarks</label><textarea name="remarks" class="w-full p-2 border">${esc(item.remarks || '')}</textarea></div>
                        <div><label>Total Cost (LKR)</label><input name="awarenessCost" type="number" class="w-full p-2 border" value="${item.awarenessCost || 0}"></div>
                    </div>`;
            }
        },
        {
            id: 'outbreaks', title: 'Outbreaks', itemName: 'Outbreak',
            render: (data) => `<table class="min-w-full bg-white text-sm"><thead class="bg-gray-200"><tr>${['Date', 'Disease', 'Status', 'Details', 'Actions'].map(h => `<th class="py-2 px-3 text-left">${h}</th>`).join('')}</tr></thead><tbody>${(data || []).map(o => `<tr><td class="py-2 px-3">${esc(o.date)}</td><td class="py-2 px-3">${esc(o.disease)}</td><td class="py-2 px-3"><span class="pill ${getOutbreakStatusColor(o.status)}">${esc(o.status)}</span></td><td class="py-2 px-3">${esc(o.details)}</td><td class="py-2 px-3"><button onclick="window.openAddEditModal('outbreaks', '${o.id}')" class="bg-yellow-500 text-white px-2 py-1 rounded hover:bg-yellow-600">Edit</button></td></tr>`).join('')}</tbody></table>`,
            formFields: (item) => `<div class="grid grid-cols-1 md:grid-cols-2 gap-4"><div><label>Date</label><input name="date" type="date" class="w-full p-2 border" value="${item.date || today()}"></div><div><label>Disease</label><input name="disease" class="w-full p-2 border" value="${esc(item.disease || '')}"></div><div><label>Status</label><select name="status" class="w-full p-2 border"><option ${item.status === 'Active' ? 'selected' : ''}>Active</option><option ${item.status === 'Contained' ? 'selected' : ''}>Contained</option><option ${item.status === 'Resolved' ? 'selected' : ''}>Resolved</option></select></div><div class="md:col-span-2"><label>Details</label><input name="details" class="w-full p-2 border" value="${esc(item.details || '')}"></div></div>`
        }
    ];

    moduleConfigs.forEach(createModule);

    const animalUnsubscribe = onSnapshot(collection(db, "users", state.userId, "animals"), (snapshot) => {
        state.animals = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        window.animals = state.animals;
        if (document.getElementById('animals').classList.contains('active')) {
            renderAnimalGrid();
        }
        updateNavCounts();
        updateNotifications();
    }, (error) => handleFirestoreError(error, 'animals'));
    state.unsubscribeListeners.push(animalUnsubscribe);

    const stockHistoryUnsubscribe = onSnapshot(collection(db, "users", state.userId, "stockHistory"), (snapshot) => {
        state.stockHistory = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        window.stockHistory = state.stockHistory;
    }, (error) => handleFirestoreError(error, 'stockHistory'));
    state.unsubscribeListeners.push(stockHistoryUnsubscribe);

    document.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', () => {
            document.querySelectorAll('.nav-link, .tab-content').forEach(el => el.classList.remove('active'));
            link.classList.add('active');
            const tabId = link.dataset.tab;
            document.getElementById(tabId).classList.add('active');
            if (tabId === 'reporting') displayReportingTab();
            else if (tabId === 'data') displayDataTab();
            else if (tabId === 'treatments') displayTreatmentsTab();
            else if (tabId === 'activity-log') displayActivityLogTab();
            else if (state.modules[tabId]) state.modules[tabId].display();
            else if (tabId === 'animals') renderAnimalGrid();
        });
    });

    document.getElementById('logout-button').addEventListener('click', handleLogout);
    closeModalBtn.addEventListener('click', () => modal.classList.remove('show'));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('show'); });
    loadingOverlay.style.display = 'none';
}

window.toggleHospital = (value) => document.getElementById('hospitalDiv').classList.toggle('hidden', value !== 'Hospitalized');
window.toggleOtherHospital = (value) => document.getElementById('hospitalOtherDiv').classList.toggle('hidden', value !== 'Other');

initAuth(initDashboard);

