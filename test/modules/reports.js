import state from './state.js';
import { esc, today } from './utils.js';
import { showAppAlert } from './ui.js';
import { jsPDF, utils, writeFileXLSX } from './db.js';

let chartInstances = {};

function displayReportingTab() {
    const container = document.getElementById('reporting');
    if (!container) return;

    container.innerHTML = `
        <div class="space-y-6">
            <div class="bg-white rounded-lg shadow-md p-6">
                <h3 class="text-xl font-bold mb-4">Report Dashboard</h3>
                <div class="flex flex-wrap gap-3 items-center">
                    <button onclick="window.setReportPreset('thisMonth')" id="preset-thisMonth" class="bg-blue-500 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-blue-600">This Month</button>
                    <button onclick="window.setReportPreset('lastMonth')" id="preset-lastMonth" class="bg-gray-200 text-gray-700 px-4 py-2 rounded-lg text-sm font-semibold hover:bg-gray-300">Last Month</button>
                    <button onclick="window.setReportPreset('thisYear')" id="preset-thisYear" class="bg-gray-200 text-gray-700 px-4 py-2 rounded-lg text-sm font-semibold hover:bg-gray-300">This Year</button>
                    <button onclick="window.setReportPreset('all')" id="preset-all" class="bg-gray-200 text-gray-700 px-4 py-2 rounded-lg text-sm font-semibold hover:bg-gray-300">All Time</button>
                    <span class="text-gray-400 mx-2">|</span>
                    <div><label class="text-xs text-gray-500">From</label><input type="date" id="report-start-date" class="p-2 border rounded text-sm"></div>
                    <div><label class="text-xs text-gray-500">To</label><input type="date" id="report-end-date" class="p-2 border rounded text-sm"></div>
                    <button onclick="window.setReportPreset('custom')" id="preset-custom" class="bg-gray-200 text-gray-700 px-4 py-2 rounded-lg text-sm hover:bg-gray-300">Apply</button>
                </div>
            </div>

            <div id="stat-cards" class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4"></div>

            <div class="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <div class="bg-white rounded-lg shadow-md p-4"><h4 class="text-sm font-bold text-gray-600 mb-2">Monthly Trends</h4><div class="max-h-48"><canvas id="chart-trends" height="120"></canvas></div></div>
                <div class="bg-white rounded-lg shadow-md p-4"><h4 class="text-sm font-bold text-gray-600 mb-2">Financial Overview</h4><div class="max-h-48"><canvas id="chart-financial" height="120"></canvas></div></div>
                <div class="bg-white rounded-lg shadow-md p-4"><h4 class="text-sm font-bold text-gray-600 mb-2">Current Occupancy</h4><div class="max-h-48"><canvas id="chart-occupancy" height="120"></canvas></div></div>
                <div class="bg-white rounded-lg shadow-md p-4"><h4 class="text-sm font-bold text-gray-600 mb-2">Top Consumed Items</h4><div class="max-h-48"><canvas id="chart-consumption" height="120"></canvas></div></div>
            </div>

            <div class="bg-white rounded-lg shadow-md p-6">
                <h3 class="text-xl font-bold mb-4">Detailed Reports</h3>
                <div class="flex flex-wrap gap-4 items-end mb-4">
                    <div><label class="block text-sm font-medium text-gray-700">Report Type</label><select id="report-data-select" class="mt-1 block w-full py-2 px-3 border border-gray-300 bg-white rounded-md shadow-sm"></select></div>
                    <button onclick="window.previewReport()" class="bg-blue-500 hover:bg-blue-600 text-white font-bold py-2 px-4 rounded-lg">Preview</button>
                    <button onclick="window.generateReport('pdf')" class="bg-red-500 hover:bg-red-600 text-white font-bold py-2 px-4 rounded-lg">Export PDF</button>
                    <button onclick="window.generateReport('xlsx')" class="bg-green-500 hover:bg-green-600 text-white font-bold py-2 px-4 rounded-lg">Export XLSX</button>
                </div>
                <div id="report-preview" class="overflow-x-auto"></div>
            </div>
        </div>`;

    const dataSelect = document.getElementById('report-data-select');
    ['Animal Master List', 'Rehomed Animals', 'Treatments', 'Activity Log', 'Donations', 'Costs', 'Stock Consumed', 'Stock Disposed', 'Vehicle Fuel & Mileage', 'Performance Summary'].forEach(name =>
        dataSelect.innerHTML += `<option value="${name}">${name}</option>`);

    document.getElementById('report-start-date').addEventListener('change', () => window.setReportPreset('custom'));
    document.getElementById('report-end-date').addEventListener('change', () => window.setReportPreset('custom'));
    dataSelect.addEventListener('change', () => window.previewReport());

    window.setReportPreset('thisMonth');
}

function getDateRange(preset) {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const firstOfMonth = `${y}-${m}-01`;
    const todayStr = today();

    if (preset === 'thisMonth') return { startDate: firstOfMonth, endDate: todayStr };
    if (preset === 'lastMonth') {
        const firstOfLast = new Date(y, now.getMonth() - 1, 1);
        const lastOfLast = new Date(y, now.getMonth(), 0);
        return {
            startDate: firstOfLast.toISOString().slice(0, 10),
            endDate: lastOfLast.toISOString().slice(0, 10)
        };
    }
    if (preset === 'thisYear') return { startDate: `${y}-01-01`, endDate: todayStr };
    return { startDate: null, endDate: null };
}

function getActiveDates() {
    const startDate = document.getElementById('report-start-date')?.value || null;
    const endDate = document.getElementById('report-end-date')?.value || today();
    return { startDate, endDate };
}

function toKey(d) { return (d || '').slice(0, 10); }
function makeDateFilter(startDate, endDate) {
    return (item) => (!startDate || toKey(item.date) >= startDate) && (!endDate || toKey(item.date) <= endDate);
}

function computePeriodMetrics(startDate, endDate) {
    const dateFilter = makeDateFilter(startDate, endDate);
    let intakeCount = 0, deathCount = 0, rehomedCount = 0, hospitalizedCount = 0;
    let occupancyCounts = { Sanctuary: 0, Hospitalized: 0, OPD: 0, 'Isolation Area': 0, Rehomed: 0, Deceased: 0 };

    state.animals.forEach(animal => {
        if (animal.status !== 'deleted') {
            const admissionKeys = ['sanctuaryAdmissionDate', 'hospitalAdmissionDate', 'arrivalDate', 'admissionDate'];
            const isIntake = admissionKeys.some(key => animal.admissionContext?.[key] && dateFilter({ date: animal.admissionContext[key] }));
            if (isIntake) intakeCount++;
            const isDeceased = animal.deceased && animal.deceased.date && dateFilter({ date: animal.deceased.date });
            if (isDeceased) deathCount++;
            const isRehomed = animal.dischargePlan && (animal.dischargePlan.destination === 'Rehomed' || animal.dischargePlan.destination === 'Client') && animal.dischargePlan.dischargeDate && dateFilter({ date: animal.dischargePlan.dischargeDate });
            if (isRehomed) rehomedCount++;
            const isHospitalized = (animal.hospitalization && animal.hospitalization.admissionDate && dateFilter({ date: animal.hospitalization.admissionDate })) || ['Hospitalized', 'OPD'].includes(animal.location);
            if (isHospitalized) hospitalizedCount++;
            if (occupancyCounts.hasOwnProperty(animal.location)) occupancyCounts[animal.location]++;
        }
    });

    const treatmentCount = state.stockHistory.filter(h =>
        h.animalId && dateFilter(h)
    ).length;

    const filteredDonations = state.donations.filter(dateFilter);
    const totalDonations = filteredDonations.reduce((sum, d) => sum + (parseFloat(d.amount) || 0), 0);

    const filteredCosts = state.monthlyCosts.filter(dateFilter);
    const totalCosts = filteredCosts.reduce((sum, c) => sum + (parseFloat(c.amount) || 0), 0);

    const lowStockCount = state.stock.filter(s => (Number(s.quantity) || 0) <= 20).length;
    const liveAnimals = state.animals.filter(a => a.status !== 'deleted' && a.location === 'Sanctuary').length;
    const hospitalizedNow = state.animals.filter(a => a.status !== 'deleted' && a.location === 'Hospitalized').length;

    return {
        intakeCount, deathCount, rehomedCount, hospitalizedCount, treatmentCount,
        totalDonations, totalCosts, netFinancial: totalDonations - totalCosts,
        occupancyCounts, lowStockCount, liveAnimals, hospitalizedNow
    };
}

function renderStatCards(startDate, endDate) {
    const m = computePeriodMetrics(startDate, endDate);
    const container = document.getElementById('stat-cards');
    if (!container) return;

    const cards = [
        { label: 'Intake', value: m.intakeCount, color: 'bg-blue-100 text-blue-800', icon: '+' },
        { label: 'Deaths', value: m.deathCount, color: 'bg-red-100 text-red-800', icon: '×' },
        { label: 'Treatments', value: m.treatmentCount, color: 'bg-green-100 text-green-800', icon: '♡' },
        { label: 'Rehomed', value: m.rehomedCount, color: 'bg-teal-100 text-teal-800', icon: '→' },
        { label: 'Donations', value: `Rs. ${m.totalDonations.toFixed(0)}`, color: 'bg-green-100 text-green-800', icon: '$' },
        { label: 'Costs', value: `Rs. ${m.totalCosts.toFixed(0)}`, color: 'bg-orange-100 text-orange-800', icon: '!' },
        { label: 'Net', value: `Rs. ${m.netFinancial.toFixed(0)}`, color: m.netFinancial >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800', icon: m.netFinancial >= 0 ? '+' : '-' },
        { label: 'In Sanctuary', value: m.liveAnimals, color: 'bg-indigo-100 text-indigo-800', icon: '#' },
        { label: 'Hospitalized', value: m.hospitalizedNow, color: 'bg-purple-100 text-purple-800', icon: 'H' },
        { label: 'Low Stock Items', value: m.lowStockCount, color: m.lowStockCount > 0 ? 'bg-yellow-100 text-yellow-800' : 'bg-gray-100 text-gray-800', icon: '!' }
    ];

    container.innerHTML = cards.map(c => `
        <div class="bg-white rounded-lg shadow-md p-4 flex items-center gap-3">
            <div class="w-10 h-10 rounded-full ${c.color} flex items-center justify-center text-lg font-bold shrink-0">${c.icon}</div>
            <div class="min-w-0">
                <div class="text-lg font-bold">${c.value}</div>
                <div class="text-xs text-gray-500">${c.label}</div>
            </div>
        </div>
    `).join('');
}

function renderCharts(startDate, endDate) {
    destroyCharts();
    if (typeof Chart === 'undefined') return;
    const commonOpts = { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, padding: 8, font: { size: 10 } } } } };

    const months = [];
    const now = new Date();
    for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        months.push({ label: d.toLocaleString('default', { month: 'short', year: '2-digit' }), year: d.getFullYear(), month: d.getMonth() + 1 });
    }

    const monthData = months.map(m => {
        const s = `${m.year}-${String(m.month).padStart(2, '0')}-01`;
        const e = new Date(m.year, m.month, 0).toISOString().slice(0, 10);
        const metrics = computePeriodMetrics(s, e);
        return metrics;
    });

    const ctx1 = document.getElementById('chart-trends')?.getContext('2d');
    if (ctx1) {
        chartInstances.trends = new Chart(ctx1, {
            type: 'bar',
            data: {
                labels: months.map(m => m.label),
                datasets: [
                    { label: 'Intake', data: monthData.map(d => d.intakeCount), backgroundColor: 'rgba(59,130,246,0.7)', borderRadius: 4 },
                    { label: 'Deaths', data: monthData.map(d => d.deathCount), backgroundColor: 'rgba(239,68,68,0.7)', borderRadius: 4 },
                    { label: 'Treatments', data: monthData.map(d => d.treatmentCount), backgroundColor: 'rgba(34,197,94,0.7)', borderRadius: 4 }
                ]
            },
            options: { ...commonOpts, scales: { x: { stacked: false }, y: { beginAtZero: true, ticks: { precision: 0 } } } }
        });
    }

    const ctx2 = document.getElementById('chart-financial')?.getContext('2d');
    if (ctx2) {
        chartInstances.financial = new Chart(ctx2, {
            type: 'bar',
            data: {
                labels: months.map(m => m.label),
                datasets: [
                    { label: 'Donations', data: monthData.map(d => d.totalDonations), backgroundColor: 'rgba(34,197,94,0.7)', borderRadius: 4 },
                    { label: 'Costs', data: monthData.map(d => d.totalCosts), backgroundColor: 'rgba(249,115,22,0.7)', borderRadius: 4 }
                ]
            },
            options: { ...commonOpts, scales: { x: { stacked: false }, y: { beginAtZero: true } } }
        });
    }

    const metrics = computePeriodMetrics(startDate, endDate);
    const occLabels = Object.keys(metrics.occupancyCounts).filter(k => metrics.occupancyCounts[k] > 0);
    const occValues = occLabels.map(k => metrics.occupancyCounts[k]);

    const ctx3 = document.getElementById('chart-occupancy')?.getContext('2d');
    if (ctx3 && occLabels.length > 0) {
        const colors = ['rgba(34,197,94,0.8)', 'rgba(249,115,22,0.8)', 'rgba(168,85,247,0.8)', 'rgba(234,179,8,0.8)', 'rgba(59,130,246,0.8)', 'rgba(239,68,68,0.8)'];
        chartInstances.occupancy = new Chart(ctx3, {
            type: 'doughnut',
            data: { labels: occLabels, datasets: [{ data: occValues, backgroundColor: colors.slice(0, occLabels.length) }] },
            options: commonOpts
        });
    }

    const itemUsage = {};
    state.stockHistory.filter(h => h.type === 'Consumed' && h.animalId && (!startDate || toKey(h) >= startDate) && (!endDate || toKey(h) <= endDate)).forEach(h => {
        itemUsage[h.name || 'Unknown'] = (itemUsage[h.name || 'Unknown'] || 0) + (Number(h.quantity) || 0);
    });
    const sorted = Object.entries(itemUsage).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const ctx4 = document.getElementById('chart-consumption')?.getContext('2d');
    if (ctx4 && sorted.length > 0) {
        chartInstances.consumption = new Chart(ctx4, {
            type: 'bar',
            data: {
                labels: sorted.map(([name]) => name.length > 15 ? name.slice(0, 15) + '..' : name),
                datasets: [{ label: 'Qty Used', data: sorted.map(([, qty]) => qty), backgroundColor: 'rgba(139,92,246,0.7)', borderRadius: 4 }]
            },
            options: { ...commonOpts, indexAxis: 'y', scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } }
        });
    }
}

function destroyCharts() {
    Object.values(chartInstances).forEach(c => { try { c.destroy(); } catch (e) { } });
    chartInstances = {};
}

window.setReportPreset = (preset) => {
    document.querySelectorAll('[id^="preset-"]').forEach(b => b.className = b.className.replace('bg-blue-500 text-white', 'bg-gray-200 text-gray-700').replace('hover:bg-blue-600', 'hover:bg-gray-300'));
    const btn = document.getElementById(`preset-${preset}`);
    if (btn) btn.className = 'bg-blue-500 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-blue-600';

    if (preset !== 'custom') {
        const range = getDateRange(preset);
        document.getElementById('report-start-date').value = range.startDate || '';
        document.getElementById('report-end-date').value = range.endDate || '';
    }

    const { startDate, endDate } = getActiveDates();
    renderStatCards(startDate, endDate);
    setTimeout(() => renderCharts(startDate, endDate), 50);
    window.previewReport();
};

function computeReportData(reportType, startDate, endDate) {
    const toKey = (d) => (d || '').slice(0, 10);
    const dateFilter = (item) => (!startDate || toKey(item.date) >= startDate) && (!endDate || toKey(item.date) <= endDate);
    let data, headers, rows, title;
    title = `${reportType} Report (${startDate || 'All Time'} to ${endDate || today()})`;

    switch (reportType) {
        case 'Animal Master List':
            data = state.animals.filter(a => a.status !== 'deleted' && a.location !== 'Deceased');
            headers = [['Name', 'App No', 'Microchip', 'Type', 'Species', 'Breed', 'Sex', 'Age', 'Status', 'Sanctuary Admission', 'Hospital Admission']];
            rows = data.map(a => [a.name, a.code, a.microchipNo || '', a.type, a.species, a.breed || '', a.sex || '', a.age || '', a.location, a.admissionContext?.sanctuaryAdmissionDate || a.admissionContext?.admissionDate || '', a.admissionContext?.hospitalAdmissionDate || '']);
            break;
        case 'Rehomed Animals':
            data = state.animals.filter(a => a.status !== 'deleted' && a.dischargePlan && (a.dischargePlan.destination === 'Rehomed' || a.dischargePlan.destination === 'Client') && (!startDate || toKey(a.dischargePlan.dischargeDate) >= startDate) && (!endDate || toKey(a.dischargePlan.dischargeDate) <= endDate));
            headers = [['Discharge Date', 'Name', 'App No', 'Destination', 'Owner Name', 'Owner Contact']];
            rows = data.map(a => [a.dischargePlan?.dischargeDate || '', a.name, a.code, a.dischargePlan?.destination || '', a.dischargePlan?.ownerName || '', a.dischargePlan?.contactNumber || '']);
            break;
        case 'Treatments':
            data = state.stockHistory.filter(h => h.animalId && dateFilter(h));
            headers = [['Date', 'Animal', 'Code', 'Stock Item', 'Quantity', 'Notes']];
            rows = data.map(h => {
                const animal = state.animals.find(a => a.id === h.animalId);
                return [h.date, h.animalName || '', animal?.code || '', h.name, `${h.quantity}`, h.reason || ''];
            });
            break;
        case 'Activity Log': {
            const allLogs = [];
            state.animals.filter(a => a.status !== 'deleted').forEach(a => {
                (a.activityLog || []).forEach(log => {
                    if ((!startDate || toKey(log.date) >= startDate) && (!endDate || toKey(log.date) <= endDate)) {
                        allLogs.push({ date: log.date, animal: a.name, code: a.code, type: log.type, details: log.details });
                    }
                });
            });
            allLogs.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
            headers = [['Date', 'Animal', 'App No', 'Activity', 'Details']];
            rows = allLogs.map(l => [l.date, l.animal, l.code || '', l.type, l.details || '']);
            data = allLogs;
            break;
        }
        case 'Donations':
            data = state.donations.filter(dateFilter);
            headers = [['Date', 'Donor', 'Type', 'Amount (LKR)', 'Details']];
            rows = data.map(d => [d.date, d.donor, d.type, d.amount, d.details]);
            break;
        case 'Costs':
            data = state.monthlyCosts.filter(dateFilter);
            headers = [['Date', 'Category', 'Item', 'Amount (LKR)']];
            rows = data.map(c => [c.date, c.category, c.item, c.amount]);
            break;
        case 'Stock Consumed':
            data = state.stockHistory.filter(h => h.type === 'Consumed' && dateFilter(h));
            headers = [['Date', 'Item Name', 'Quantity', 'Reason']];
            rows = data.map(h => [h.date, h.name, h.quantity, h.reason]);
            break;
        case 'Stock Disposed':
            data = state.stockHistory.filter(h => h.type === 'Disposed' && dateFilter(h));
            headers = [['Date', 'Item Name', 'Quantity', 'Reason']];
            rows = data.map(h => [h.date, h.name, h.quantity, h.reason]);
            break;
        case 'Vehicle Fuel & Mileage':
            data = state.vehicles.filter(v => v.type === 'Vehicle');
            headers = [['Name', 'Model', 'Mileage (km)', 'Total Fuel Cost (LKR)']];
            rows = data.map(v => [v.name, v.model, v.mileage, v.totalFuelCost]);
            break;
        case 'Performance Summary': {
            const m = computePeriodMetrics(startDate, endDate);
            headers = [['Metric', 'Value']];
            rows = [
                ['Intake Count', m.intakeCount],
                ['Death Count', m.deathCount],
                ['Net Change', m.intakeCount - m.deathCount],
                ['Rehomed Count', m.rehomedCount],
                ['Hospitalized / OPD Count', m.hospitalizedCount],
                ['Treatment Count', m.treatmentCount],
                ['--- Current Occupancy ---', ''],
                ...Object.entries(m.occupancyCounts).filter(([_, v]) => v > 0).map(([k, v]) => [k, v]),
                ['--- Financial ---', ''],
                ['Total Donations (LKR)', m.totalDonations.toFixed(2)],
                ['Total Costs (LKR)', m.totalCosts.toFixed(2)],
                ['Net Financial (LKR)', m.netFinancial.toFixed(2)]
            ];
            break;
        }
        default:
            return null;
    }
    return { headers, rows, title };
}

function sanitizeSheetName(name) {
    return String(name).replace(/[:\\\/\?\*\[\]]/g, '_').slice(0, 31);
}

function buildMultiSheetWorkbook(reportType, startDate, endDate) {
    const dateFilter = makeDateFilter(startDate, endDate);
    const wb = utils.book_new();
    const result = computeReportData(reportType, startDate, endDate);
    if (result && result.rows.length > 0) {
        utils.book_append_sheet(wb, utils.aoa_to_sheet([result.headers[0], ...result.rows]), sanitizeSheetName(reportType));
    }

    switch (reportType) {
        case 'Performance Summary': {
            const m = computePeriodMetrics(startDate, endDate);
            // Intake Details
            const intakeRows = [['Animal', 'App No', 'Species', 'Admission Date', 'Location', 'Status']];
            state.animals.filter(a => a.status !== 'deleted').forEach(a => {
                const keys = ['sanctuaryAdmissionDate', 'hospitalAdmissionDate', 'arrivalDate', 'admissionDate'];
                const intakeDate = keys.map(k => a.admissionContext?.[k]).find(Boolean);
                if (intakeDate && dateFilter({ date: intakeDate }))
                    intakeRows.push([a.name || '', a.code || '', a.species || '', intakeDate, a.location || '', a.status || '']);
            });
            if (intakeRows.length > 1) utils.book_append_sheet(wb, utils.aoa_to_sheet(intakeRows), sanitizeSheetName('Intake Details'));
            // Death Details
            const deathRows = [['Animal', 'App No', 'Species', 'Death Date', 'Cause']];
            state.animals.filter(a => a.deceased?.date && dateFilter({ date: a.deceased.date })).forEach(a => {
                deathRows.push([a.name || '', a.code || '', a.species || '', a.deceased.date, a.deceased.cause || '']);
            });
            if (deathRows.length > 1) utils.book_append_sheet(wb, utils.aoa_to_sheet(deathRows), sanitizeSheetName('Death Details'));
            // Rehomed Details
            const rehomeRows = [['Animal', 'App No', 'Species', 'Discharge Date', 'Destination']];
            state.animals.filter(a => a.dischargePlan && ['Rehomed', 'Client'].includes(a.dischargePlan.destination) && a.dischargePlan.dischargeDate && dateFilter({ date: a.dischargePlan.dischargeDate })).forEach(a => {
                rehomeRows.push([a.name || '', a.code || '', a.species || '', a.dischargePlan.dischargeDate, a.dischargePlan.destination || '']);
            });
            if (rehomeRows.length > 1) utils.book_append_sheet(wb, utils.aoa_to_sheet(rehomeRows), sanitizeSheetName('Rehomed Details'));
            // Hospitalized/OPD
            const hospRows = [['Animal', 'App No', 'Species', 'Location', 'Admission Date', 'Condition']];
            state.animals.filter(a => a.status !== 'deleted' && ['Hospitalized', 'OPD'].includes(a.location)).forEach(a => {
                hospRows.push([a.name || '', a.code || '', a.species || '', a.location, a.hospitalization?.admissionDate || '', a.medicalCondition || '']);
            });
            if (hospRows.length > 1) utils.book_append_sheet(wb, utils.aoa_to_sheet(hospRows), sanitizeSheetName('Hospitalized-OPD'));
            // Treatment Details
            const treatRows = [['Date', 'Animal', 'App No', 'Item', 'Quantity', 'Unit']];
            state.stockHistory.filter(h => h.animalId && dateFilter(h)).forEach(h => {
                const a = state.animals.find(an => an.id === h.animalId);
                treatRows.push([h.date || '', a?.name || 'Unknown', a?.code || '', h.itemName || '', String(h.quantity || ''), h.unit || '']);
            });
            if (treatRows.length > 1) utils.book_append_sheet(wb, utils.aoa_to_sheet(treatRows), sanitizeSheetName('Treatment Details'));
            break;
        }
        case 'Animal Master List': {
            // By Location
            const locGroups = {};
            state.animals.filter(a => a.status !== 'deleted').forEach(a => {
                const loc = a.location || 'Unknown';
                if (!locGroups[loc]) locGroups[loc] = [];
                locGroups[loc].push(a);
            });
            Object.keys(locGroups).sort().forEach(loc => {
                const rows = [['Name', 'App No', 'Species', 'Status', 'Location']];
                locGroups[loc].forEach(a => rows.push([a.name || '', a.code || '', a.species || '', a.status || '', a.location || '']));
                utils.book_append_sheet(wb, utils.aoa_to_sheet(rows), sanitizeSheetName(`Loc-${loc}`));
            });
            // By Species
            const speciesSummaries = [['Species', 'Count']];
            const speciesCount = {};
            state.animals.filter(a => a.status !== 'deleted').forEach(a => {
                const s = a.species || 'Unknown';
                speciesCount[s] = (speciesCount[s] || 0) + 1;
            });
            Object.entries(speciesCount).sort().forEach(([k, v]) => speciesSummaries.push([k, v]));
            if (speciesSummaries.length > 1) utils.book_append_sheet(wb, utils.aoa_to_sheet(speciesSummaries), sanitizeSheetName('By Species'));
            break;
        }
        case 'Rehomed Animals': {
            const destGroups = {};
            state.animals.filter(a => a.dischargePlan && ['Rehomed', 'Client'].includes(a.dischargePlan.destination) && dateFilter({ date: a.dischargePlan.dischargeDate })).forEach(a => {
                const d = a.dischargePlan.destination || 'Unknown';
                if (!destGroups[d]) destGroups[d] = [];
                destGroups[d].push(a);
            });
            Object.keys(destGroups).sort().forEach(d => {
                const rows = [['Name', 'App No', 'Discharge Date', 'Owner', 'Contact']];
                destGroups[d].forEach(a => rows.push([a.name || '', a.code || '', a.dischargePlan.dischargeDate || '', a.dischargePlan.ownerName || '', a.dischargePlan.contactNumber || '']));
                utils.book_append_sheet(wb, utils.aoa_to_sheet(rows), sanitizeSheetName(`Dest-${d}`));
            });
            break;
        }
        case 'Treatments': {
            // By Animal
            const animGroups = {};
            state.stockHistory.filter(h => h.animalId && dateFilter(h)).forEach(h => {
                const key = h.animalId || 'Unknown';
                if (!animGroups[key]) animGroups[key] = [];
                animGroups[key].push(h);
            });
            Object.keys(animGroups).forEach(aid => {
                const a = state.animals.find(an => an.id === aid);
                const label = a?.name || aid;
                const rows = [['Date', 'Item', 'Quantity', 'Unit', 'Reason']];
                animGroups[aid].forEach(h => rows.push([h.date || '', h.itemName || '', String(h.quantity || ''), h.unit || '', h.reason || '']));
                utils.book_append_sheet(wb, utils.aoa_to_sheet(rows), sanitizeSheetName(label));
            });
            break;
        }
        case 'Activity Log': {
            // By Activity Type
            const typeGroups = {};
            state.animals.filter(a => a.status !== 'deleted').forEach(a => {
                (a.activityLog || []).forEach(log => {
                    if (dateFilter({ date: log.date })) {
                        const t = log.type || 'Unknown';
                        if (!typeGroups[t]) typeGroups[t] = [];
                        typeGroups[t].push({ ...log, animal: a.name, code: a.code });
                    }
                });
            });
            Object.keys(typeGroups).sort().forEach(t => {
                const rows = [['Date', 'Animal', 'App No', 'Details']];
                typeGroups[t].forEach(l => rows.push([l.date || '', l.animal || '', l.code || '', l.details || '']));
                utils.book_append_sheet(wb, utils.aoa_to_sheet(rows), sanitizeSheetName(t));
            });
            break;
        }
        case 'Donations': {
            // By Donor
            const donorGroups = {};
            state.donations.filter(dateFilter).forEach(d => {
                const donor = d.donor || 'Anonymous';
                if (!donorGroups[donor]) donorGroups[donor] = [];
                donorGroups[donor].push(d);
            });
            Object.keys(donorGroups).sort().forEach(donor => {
                const rows = [['Date', 'Type', 'Amount (LKR)', 'Details']];
                let total = 0;
                donorGroups[donor].forEach(d => {
                    rows.push([d.date || '', d.type || '', d.amount || '', d.details || '']);
                    total += parseFloat(d.amount) || 0;
                });
                rows.push(['', 'Total', total.toFixed(2), '']);
                utils.book_append_sheet(wb, utils.aoa_to_sheet(rows), sanitizeSheetName(donor));
            });
            break;
        }
        case 'Costs': {
            // By Category
            const catGroups = {};
            state.monthlyCosts.filter(dateFilter).forEach(c => {
                const cat = c.category || 'Other';
                if (!catGroups[cat]) catGroups[cat] = [];
                catGroups[cat].push(c);
            });
            Object.keys(catGroups).sort().forEach(cat => {
                const rows = [['Date', 'Item', 'Amount (LKR)']];
                let total = 0;
                catGroups[cat].forEach(c => {
                    rows.push([c.date || '', c.item || '', c.amount || '']);
                    total += parseFloat(c.amount) || 0;
                });
                rows.push(['', 'Total', total.toFixed(2)]);
                utils.book_append_sheet(wb, utils.aoa_to_sheet(rows), sanitizeSheetName(cat));
            });
            break;
        }
        case 'Stock Consumed': {
            // By Item
            const itemGroups = {};
            state.stockHistory.filter(h => h.type === 'Consumed' && dateFilter(h)).forEach(h => {
                const name = h.name || 'Unknown';
                if (!itemGroups[name]) itemGroups[name] = [];
                itemGroups[name].push(h);
            });
            Object.keys(itemGroups).sort().forEach(name => {
                const rows = [['Date', 'Quantity', 'Reason']];
                let total = 0;
                itemGroups[name].forEach(h => {
                    rows.push([h.date || '', String(h.quantity || ''), h.reason || '']);
                    total += parseFloat(h.quantity) || 0;
                });
                rows.push(['Total', String(total), '']);
                utils.book_append_sheet(wb, utils.aoa_to_sheet(rows), sanitizeSheetName(name));
            });
            break;
        }
        case 'Stock Disposed': {
            // By Item
            const itemGroups = {};
            state.stockHistory.filter(h => h.type === 'Disposed' && dateFilter(h)).forEach(h => {
                const name = h.name || 'Unknown';
                if (!itemGroups[name]) itemGroups[name] = [];
                itemGroups[name].push(h);
            });
            Object.keys(itemGroups).sort().forEach(name => {
                const rows = [['Date', 'Quantity', 'Reason']];
                itemGroups[name].forEach(h => rows.push([h.date || '', String(h.quantity || ''), h.reason || '']));
                utils.book_append_sheet(wb, utils.aoa_to_sheet(rows), sanitizeSheetName(name));
            });
            break;
        }
        case 'Vehicle Fuel & Mileage': {
            // Per vehicle detail
            const rows = [['Name', 'Model', 'Mileage (km)', 'Total Fuel Cost (LKR)']];
            state.vehicles.filter(v => v.type === 'Vehicle').forEach(v => {
                rows.push([v.name || '', v.model || '', v.mileage || '', v.totalFuelCost || '']);
            });
            if (rows.length > 1) utils.book_append_sheet(wb, utils.aoa_to_sheet(rows), sanitizeSheetName('Vehicle Details'));
            break;
        }
    }
    return wb;
}

window.previewReport = () => {
    const reportType = document.getElementById('report-data-select').value;
    const { startDate, endDate } = getActiveDates();
    const result = computeReportData(reportType, startDate, endDate);
    const container = document.getElementById('report-preview');
    if (!result || !result.rows || result.rows.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center py-8">No data found for the selected criteria.</p>';
        return;
    }
    const showRows = result.rows.slice(0, 100);
    container.innerHTML = `
        <p class="text-sm text-gray-500 mb-2">${result.title} (showing ${showRows.length} of ${result.rows.length} records)</p>
        <div class="max-h-80 overflow-y-auto border rounded">
            <table class="min-w-full bg-white text-xs">
                <thead class="bg-gray-200 sticky top-0"><tr>${result.headers[0].map(h => `<th class="py-2 px-3 text-left whitespace-nowrap">${esc(h)}</th>`).join('')}</tr></thead>
                <tbody>${showRows.map(row => `<tr class="border-b hover:bg-gray-50">${row.map(c => `<td class="py-1.5 px-3 whitespace-nowrap">${esc(String(c ?? ''))}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
        </div>`;
};

window.generateReport = (format) => {
    const reportType = document.getElementById('report-data-select').value;
    const { startDate, endDate } = getActiveDates();
    if (!startDate && reportType !== 'Animal Master List' && reportType !== 'Vehicle Fuel & Mileage') {
        return showAppAlert('Date Required', 'Please select a date range for this report type.');
    }
    const result = computeReportData(reportType, startDate, endDate);
    if (!result || !result.rows || result.rows.length === 0) return showAppAlert('No Data', 'No data found for the selected criteria.');

    if (format === 'pdf') {
        const doc = new jsPDF({ orientation: result.headers[0].length > 6 ? 'landscape' : 'portrait' });
        doc.setFontSize(16);
        doc.text(result.title, 20, 25);
        doc.autoTable({ startY: 35, head: result.headers, body: result.rows, theme: 'grid', styles: { fontSize: 7 } });
        doc.save(`${reportType.replace(/\s/g, '_')}_Report.pdf`);
    } else if (format === 'xlsx') {
        const wb = buildMultiSheetWorkbook(reportType, startDate, endDate);
        writeFileXLSX(wb, `${reportType.replace(/\s/g, '_')}_Report.xlsx`);
    }
};

export { displayReportingTab };


