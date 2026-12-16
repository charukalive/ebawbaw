import { db, collection, addDoc, doc, updateDoc, getDoc } from './db.js';
import state from './state.js';
import { esc, today } from './utils.js';
import { modal, modalHeader, modalBody, closeAppModal, showAppAlert, handleFirestoreError } from './ui.js';

async function addStockHistory(stockId, type, quantity, reason = '', date = null, animalId = null, animalName = null) {
    try {
        const stockItem = state.stock.find(s => s.id === stockId);
        if (!stockItem) return;
        await addDoc(collection(db, "users", state.userId, "stockHistory"), {
            stockId: stockId,
            name: stockItem.name,
            date: date || today(),
            type: type,
            quantity: Number(quantity) || 0,
            reason: reason,
            animalId: animalId,
            animalName: animalName
        });
    } catch (error) {
        handleFirestoreError(error, "adding stock history");
    }
}

window.handleStockActionFromEdit = async (stockId) => {
    try {
        if (!state.userId) return showAppAlert('Error', 'You must be logged in to perform actions.');
        const item = (state.stock || []).find(s => s.id === stockId);
        if (!item) return showAppAlert('Not Found', 'Could not find this stock item.');

        const typeEl = document.getElementById('stockActionType');
        const qtyEl = document.getElementById('stockActionQuantity');
        const noteEl = document.getElementById('stockActionReason');

        if (!typeEl || !qtyEl) return showAppAlert('Error', 'Action controls were not found in the form.');

        const actionType = String(typeEl.value || '').trim();
        const actionQty = Number(qtyEl.value || 0);
        const reason = String(noteEl?.value || '').trim();

        if (!['consume', 'dispose', 'donate'].includes(actionType)) {
            return showAppAlert('Invalid Action', 'Please choose a valid action type.');
        }
        if (!Number.isFinite(actionQty) || actionQty <= 0) {
            return showAppAlert('Invalid Quantity', 'Quantity must be a positive number.');
        }
        const currentQty = Number(item.quantity || 0);
        if (actionQty > currentQty) {
            return showAppAlert('Insufficient Stock', `Only ${currentQty} ${item.unit || ''} available.`);
        }

        const newQty = Math.max(0, currentQty - actionQty);
        await updateDoc(doc(db, "users", state.userId, "stock", stockId), { quantity: newQty });

        const historyType = actionType === 'consume' ? 'Consumed'
            : actionType === 'dispose' ? 'Disposed'
                : 'Donated';
        await addStockHistory(stockId, historyType, actionQty, reason, null, null, null);

        showAppAlert('Success', `${historyType} ${actionQty} ${item.unit || ''} of "${item.name}". Remaining: ${newQty}.`);
    } catch (error) {
        console.error('Stock action error:', error);
        handleFirestoreError(error, 'performing stock action');
    }
};

window.openStockHistoryModal = (stockId) => {
    const item = (state.stock || []).find(s => s.id === stockId);
    if (!item) return showAppAlert('Not Found', 'Could not find this stock item.');

    const rows = (state.stockHistory || [])
        .filter(h => h.stockId === stockId)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .map(h => `
            <tr class="border-b">
                <td class="py-2 px-3">${esc(h.date)}</td>
                <td class="py-2 px-3">${esc(h.type)}</td>
                <td class="py-2 px-3">${esc(h.quantity)}</td>
                <td class="py-2 px-3">${esc(h.reason)}</td>
            </tr>
        `).join('') || `<tr><td colspan="4" class="py-4 text-center text-gray-500">No history yet.</td></tr>`;

    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-gray-800">History: ${esc(item.name)}</h2>`;
    modalBody.innerHTML = `
        <div class="overflow-x-auto">
            <table class="min-w-full bg-white text-sm">
                <thead class="bg-gray-200">
                    <tr>
                        <th class="py-2 px-3 text-left">Date</th>
                        <th class="py-2 px-3 text-left">Action</th>
                        <th class="py-2 px-3 text-left">Quantity</th>
                        <th class="py-2 px-3 text-left">Reason</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>
        </div>
    `;
    modal.classList.add('show');
};

export { addStockHistory };



