import state from './state.js';
import { esc, today } from './utils.js';

function displayActivityLogTab() {
    const container = document.getElementById('activity-log');
    if (!container) return;

    const allLogs = [];
    state.animals.filter(a => a.status !== 'deleted').forEach(a => {
        (a.activityLog || []).forEach(log => {
            allLogs.push({ date: log.date, animalId: a.id, animal: a.name, code: a.code, type: log.type, details: log.details, attachment: log.attachment });
        });
    });
    allLogs.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const totalLogs = allLogs.length;

    container.innerHTML = `
        <div class="space-y-4">
            <div class="flex justify-between items-center flex-wrap gap-2">
                <h2 class="text-2xl font-bold text-gray-800">Activity Log</h2>
                <div class="text-sm text-gray-500">${totalLogs} total entries</div>
            </div>
            <div class="flex flex-wrap gap-4 items-center">
                <div><label class="text-sm font-medium">From</label><input type="date" id="alog-filter-start" class="p-2 border rounded text-sm"></div>
                <div><label class="text-sm font-medium">To</label><input type="date" id="alog-filter-end" class="p-2 border rounded text-sm"></div>
                <div><label class="text-sm font-medium">Animal</label><input type="text" id="alog-filter-animal" class="p-2 border rounded text-sm" placeholder="Search animal..."></div>
                <div><label class="text-sm font-medium">Type</label><select id="alog-filter-type" class="p-2 border rounded text-sm">
                    <option value="">All Types</option>
                    <option value="Admission">Admission</option>
                    <option value="Treatment">Treatment</option>
                    <option value="Hospital Admission">Hospital Admission</option>
                    <option value="Discharged">Discharged</option>
                    <option value="Rehomed">Rehomed</option>
                    <option value="Deceased">Deceased</option>
                    <option value="Update">Update</option>
                    <option value="Record Added">Record Added</option>
                    <option value="Record Deleted">Record Deleted</option>
                    <option value="Deleted">Deleted</option>
                </select></div>
                <button onclick="window.renderActivityLogTable()" class="bg-blue-500 text-white px-4 py-2 rounded text-sm">Filter</button>
                <button onclick="document.getElementById('alog-filter-start').value='';document.getElementById('alog-filter-end').value='';document.getElementById('alog-filter-animal').value='';document.getElementById('alog-filter-type').value='';window.renderActivityLogTable()" class="bg-gray-500 text-white px-4 py-2 rounded text-sm">Clear</button>
            </div>
            <div id="alog-table-container" class="overflow-x-auto"></div>
        </div>`;
    window.renderActivityLogTable();
}

window.renderActivityLogTable = () => {
    const container = document.getElementById('alog-table-container');
    if (!container) return;

    const startDate = document.getElementById('alog-filter-start')?.value || '';
    const endDate = document.getElementById('alog-filter-end')?.value || '';
    const animalFilter = (document.getElementById('alog-filter-animal')?.value || '').toLowerCase();
    const typeFilter = document.getElementById('alog-filter-type')?.value || '';

    const logs = [];
    state.animals.filter(a => a.status !== 'deleted').forEach(a => {
        (a.activityLog || []).forEach(log => {
            const d = (log.date || '').slice(0, 10);
            if (startDate && d < startDate) return;
            if (endDate && d > endDate) return;
            if (animalFilter && !(a.name || '').toLowerCase().includes(animalFilter)) return;
            if (typeFilter && log.type !== typeFilter) return;
            logs.push({ date: log.date, animalId: a.id, animal: a.name, code: a.code, type: log.type, details: log.details });
        });
    });
    logs.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    if (logs.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center py-8">No activity log entries found.</p>';
        return;
    }

    const typeColors = {
        'Admission': 'bg-blue-100 text-blue-800',
        'Treatment': 'bg-green-100 text-green-800',
        'Hospital Admission': 'bg-indigo-100 text-indigo-800',
        'Discharged': 'bg-teal-100 text-teal-800',
        'Rehomed': 'bg-purple-100 text-purple-800',
        'Deceased': 'bg-red-100 text-red-800',
        'Update': 'bg-yellow-100 text-yellow-800',
        'Deleted': 'bg-gray-100 text-gray-800',
        'Record Added': 'bg-green-100 text-green-800',
        'Record Deleted': 'bg-red-100 text-red-800'
    };

    container.innerHTML = `
        <table class="min-w-full bg-white text-sm">
            <thead class="bg-gray-200">
                <tr>
                    <th class="py-2 px-3 text-left">Date</th>
                    <th class="py-2 px-3 text-left">Animal</th>
                    <th class="py-2 px-3 text-left">App No</th>
                    <th class="py-2 px-3 text-left">Activity</th>
                    <th class="py-2 px-3 text-left">Details</th>
                </tr>
            </thead>
            <tbody>${logs.map(l => `
                <tr class="border-b hover:bg-gray-50">
                    <td class="py-2 px-3">${esc(l.date)}</td>
                    <td class="py-2 px-3"><button class="text-blue-600 hover:underline" onclick="window.openAnimalModal('${esc(l.animalId)}')">${esc(l.animal)}</button></td>
                    <td class="py-2 px-3">${esc(l.code || '')}</td>
                    <td class="py-2 px-3"><span class="px-2 py-0.5 text-xs rounded-full ${typeColors[l.type] || 'bg-gray-100 text-gray-800'}">${esc(l.type)}</span></td>
                    <td class="py-2 px-3 text-gray-600">${esc(l.details || '')}</td>
                </tr>
            `).join('')}</tbody>
        </table>
        <p class="text-sm text-gray-500 mt-2">Showing ${logs.length} entries</p>`;
};

export { displayActivityLogTab };
