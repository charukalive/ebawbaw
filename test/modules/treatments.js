import state from './state.js';
import { esc, today } from './utils.js';
import { showAppAlert } from './ui.js';

function displayTreatmentsTab() {
    const container = document.getElementById('treatments');
    if (!container) return;

    const treatments = (state.stockHistory || []).filter(h => h.animalId);
    const totalCount = treatments.length;
    const totalQty = treatments.reduce((sum, t) => sum + (Number(t.quantity) || 0), 0);

    container.innerHTML = `
        <div class="space-y-4">
            <div class="flex justify-between items-center flex-wrap gap-2">
                <h2 class="text-2xl font-bold text-gray-800">Treatment Records</h2>
                <div class="text-sm text-gray-500">${totalCount} treatments · ${totalQty} total items used</div>
            </div>
            <div class="flex flex-wrap gap-4 items-center">
                <div><label class="text-sm font-medium">From</label><input type="date" id="treat-filter-start" class="p-2 border rounded text-sm"></div>
                <div><label class="text-sm font-medium">To</label><input type="date" id="treat-filter-end" class="p-2 border rounded text-sm"></div>
                <div><label class="text-sm font-medium">Animal</label><input type="text" id="treat-filter-animal" class="p-2 border rounded text-sm" placeholder="Search animal..."></div>
                <button onclick="window.renderTreatmentsTable()" class="bg-blue-500 text-white px-4 py-2 rounded text-sm">Filter</button>
                <button onclick="document.getElementById('treat-filter-start').value='';document.getElementById('treat-filter-end').value='';document.getElementById('treat-filter-animal').value='';window.renderTreatmentsTable()" class="bg-gray-500 text-white px-4 py-2 rounded text-sm">Clear</button>
            </div>
            <div id="treatments-table-container" class="overflow-x-auto"></div>
        </div>`;
    window.renderTreatmentsTable();
}

window.renderTreatmentsTable = () => {
    const container = document.getElementById('treatments-table-container');
    if (!container) return;

    const startDate = document.getElementById('treat-filter-start')?.value || '';
    const endDate = document.getElementById('treat-filter-end')?.value || '';
    const animalFilter = (document.getElementById('treat-filter-animal')?.value || '').toLowerCase();

    const dateFilter = (item) => {
        const d = (item.date || '').slice(0, 10);
        return (!startDate || d >= startDate) && (!endDate || d <= endDate);
    };

    const treatments = (state.stockHistory || []).filter(h => {
        if (!h.animalId) return false;
        if (!dateFilter(h)) return false;
        if (animalFilter && !(h.animalName || '').toLowerCase().includes(animalFilter)) return false;
        return true;
    });

    if (treatments.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center py-8">No treatments found for the selected criteria.</p>';
        return;
    }

    const rows = treatments.sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(t => `
        <tr class="border-b hover:bg-gray-50">
            <td class="py-2 px-3 text-sm">${esc(t.date)}</td>
            <td class="py-2 px-3 text-sm"><button class="text-blue-600 hover:underline" onclick="window.openAnimalModal('${esc(t.animalId)}')">${esc(t.animalName || 'Unknown')}</button></td>
            <td class="py-2 px-3 text-sm">${esc(t.name)}</td>
            <td class="py-2 px-3 text-sm">${esc(t.quantity)}</td>
            <td class="py-2 px-3 text-sm">${esc(t.reason || '')}</td>
        </tr>
    `).join('');

    container.innerHTML = `
        <table class="min-w-full bg-white text-sm">
            <thead class="bg-gray-200">
                <tr>
                    <th class="py-2 px-3 text-left">Date</th>
                    <th class="py-2 px-3 text-left">Animal</th>
                    <th class="py-2 px-3 text-left">Stock Item</th>
                    <th class="py-2 px-3 text-left">Qty</th>
                    <th class="py-2 px-3 text-left">Notes</th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>
        <p class="text-sm text-gray-500 mt-2">Showing ${treatments.length} treatment(s)</p>`;
};

export { displayTreatmentsTab };
