import { db, collection, addDoc, doc, updateDoc, deleteDoc, getDoc, jsPDF } from './db.js';
import state from './state.js';
import { esc, debounce, today, getStatusColor, fileToBase64, validateFileSize } from './utils.js';
import { modal, modalHeader, modalBody, closeAppModal, showAppAlert, handleFirestoreError, showLoading } from './ui.js';
import { uploadFile } from './upload.js';
import { addStockHistory } from './stock.js';

async function addActivityLog(animalId, type, details, attachment = null, logDate = null) {
    try {
        const animalRef = doc(db, "users", state.userId, "animals", animalId);
        const animalDoc = await getDoc(animalRef);
        const animal = animalDoc.data();
        const newLog = { date: logDate || today(), type, details, attachment };
        const updatedLog = [newLog, ...(animal.activityLog || [])];
        await updateDoc(animalRef, { activityLog: updatedLog });
    } catch (error) {
        handleFirestoreError(error, "adding activity log");
    }
}

function setupAnimalDashboard() {
    const container = document.getElementById('animals');
    if (!container) return;
    container.innerHTML = `
        <div class="bg-white rounded-b-lg shadow-md p-4 mb-8">
            <div class="flex flex-wrap gap-4 justify-between items-center">
                <div class="flex flex-wrap gap-4 items-center flex-grow">
                    <input type="text" id="searchInput" class="w-full sm:w-auto p-3 pl-10 border rounded-lg flex-grow min-w-[200px]" placeholder="Search by name, appointment no, microchip...">
                    <select id="filterAnimalType" class="w-full sm:w-auto p-3 border rounded-lg flex-grow min-w-[200px]">
                        <option value="All">All Animals</option>
                        <option value="Domestic">Domestic Animals</option>
                        <option value="Farm">Farm Animals</option>
                        <option value="Wild">Wild Animals</option>
                    </select>
                    <select id="filterAnimalLocation" class="w-full sm:w-auto p-3 border rounded-lg flex-grow min-w-[200px]">
                        <option value="All">All Statuses</option>
                        <option value="Sanctuary">In Sanctuary</option>
                        <option value="Hospitalized">Hospitalized</option>
                        <option value="OPD">OPD Treated</option>
                        <option value="Rehomed">Rehomed</option>
                        <option value="Deceased">Deceased</option>
                        <option value="Deleted">Deleted Records</option>
                    </select>
                </div>
                <div class="flex gap-4">
                    <button onclick="window.openAddEditAnimalModal()" class="bg-blue-500 hover:bg-blue-600 text-white font-bold py-2 px-4 rounded-lg">Admit Animal</button>
                </div>
            </div>
            <div id="animal-summary-bar" class="mt-4 text-sm font-semibold text-gray-700"></div>
        </div>
        <div id="animalGrid" class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6"></div>
    `;
    document.getElementById('filterAnimalType').addEventListener('change', renderAnimalGrid);
    document.getElementById('filterAnimalLocation').addEventListener('change', renderAnimalGrid);
    document.getElementById('searchInput').addEventListener('input', debounce(renderAnimalGrid, 200));
}

function renderAnimalGrid() {
    const typeFilter = document.getElementById('filterAnimalType').value;
    const locationFilter = document.getElementById('filterAnimalLocation').value;
    const searchTerm = document.getElementById('searchInput').value.toLowerCase();

    const filteredAnimals = state.animals.filter(animal => {
        const searchMatch = (animal.name?.toLowerCase().includes(searchTerm) || animal.code?.toLowerCase().includes(searchTerm) || animal.microchipNo?.toLowerCase().includes(searchTerm) || animal.serialNo?.toLowerCase().includes(searchTerm));
        const typeMatch = (typeFilter === 'All') || (animal.type === typeFilter);
        if (locationFilter === 'Deleted') {
            return animal.status === 'deleted' && searchMatch && typeMatch;
        }
        if (animal.status === 'deleted') return false;
        const locationMatch = (locationFilter === 'All') || (animal.location === locationFilter);
        return locationMatch && searchMatch && typeMatch;
    });

    const grid = document.getElementById('animalGrid');
    if (!grid) return;
    grid.innerHTML = '';
    filteredAnimals.forEach(animal => {
        const card = document.createElement('div');
        card.className = 'bg-white rounded-lg shadow-md p-4 flex flex-col items-center text-center cursor-pointer hover:shadow-lg transition';

        const needsUpdate = ['Sanctuary', 'Hospitalized', 'Isolation Area'].includes(animal.location) && (() => {
            if (!animal.activityLog || animal.activityLog.length === 0) return true;
            const lastLogDate = new Date(animal.activityLog[0].date);
            const todayDate = new Date();
            const diffTime = Math.abs(todayDate - lastLogDate);
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            return diffDays > 14;
        })();

        card.innerHTML = `
            <img src="${animal.picture || 'https://placehold.co/200x200/cccccc/333333?text=No+Image'}" alt="${esc(animal.name)}" class="w-24 h-24 rounded-full object-cover mb-2" onerror="this.onerror=null;this.src='https://placehold.co/200x200/cccccc/333333?text=No+Image';">
            <h3 class="text-lg font-bold text-gray-800 flex items-center justify-center">
                ${esc(animal.name)}
                ${needsUpdate ? '<span class="ml-2 w-3 h-3 bg-red-500 rounded-full" title="Bi-weekly update overdue"></span>' : ''}
            </h3>
            <p class="text-xs text-gray-400 font-mono mb-1">${esc(animal.code)}</p>
            <p class="text-xs text-gray-500">${esc(animal.caseNumber)}</p>
            <span class="mt-2 px-2 py-1 text-xs font-semibold rounded-full ${getStatusColor(animal.location)}">${esc(animal.location)}</span>
        `;
        card.addEventListener('click', () => window.openAnimalModal(animal.id));
        grid.appendChild(card);
    });

    const summaryBar = document.getElementById('animal-summary-bar');
    if (summaryBar) {
        const typeText = typeFilter === 'All' ? 'Animals' : `${esc(typeFilter)} Animals`;
        const locationText = locationFilter === 'All' ? '' : `in ${esc(locationFilter)}`;
        summaryBar.textContent = `Showing ${filteredAnimals.length} ${typeText} ${locationText}`;
    }
}

function openAnimalModal(animalId) {
    const animal = state.animals.find(a => a.id === animalId);
    if (!animal) return;

    const renderDetail = (label, value) => value ? `<p><strong>${esc(label)}:</strong> ${esc(value)}</p>` : '';

    const deceasedInfo = animal.location === 'Deceased' && animal.deceased ? `
        <div class="bg-red-50 p-3 rounded-lg text-sm mt-4">
            <h4 class="font-bold text-red-800 mb-2">Deceased Information</h4>
            <p><strong>Date of Death:</strong> ${esc(animal.deceased.date)}</p>
            <p><strong>Cause of Death:</strong> ${esc(animal.deceased.cause)}</p>
            <p><strong>Reported By:</strong> ${esc(animal.deceased.reportedBy)}</p>
            ${animal.deceased.verifiedBy ? `<p><strong>Verified By:</strong> ${esc(animal.deceased.verifiedBy)}</p>` : ''}
            ${animal.deceased.notes ? `<p><strong>Notes:</strong> ${esc(animal.deceased.notes)}</p>` : ''}
            ${animal.deceased.attachmentUrl ? `<p><strong>Attachment:</strong> <a href="${animal.deceased.attachmentUrl}" target="_blank" class="text-blue-500">View File</a></p>` : ''}
        </div>
    ` : '';

    const followUpLog = (animal.followUps || []).map(f => `
        <tr class="border-b">
            <td class="py-2 px-3">${esc(f.date)}</td>
            <td class="py-2 px-3">${esc(f.checkType)}</td>
            <td class="py-2 px-3">${esc(f.outcome)}</td>
            <td class="py-2 px-3">${esc(f.contactedBy)}</td>
        </tr>`).join('');

    const animalTreatments = (state.stockHistory || []).filter(h => h.animalId === animalId);
    const treatmentSummary = animalTreatments.length > 0 ? `
        <div class="border rounded-lg">
            <div class="collapsible-header bg-gray-100 p-3 font-bold" onclick="this.nextElementSibling.classList.toggle('open')">Treatment History (${animalTreatments.length} total)</div>
            <div class="collapsible-content p-3 text-sm">
                <table class="min-w-full text-sm">
                    <thead><tr class="border-b"><th class="py-1 pr-2 text-left">Date</th><th class="py-1 pr-2 text-left">Item</th><th class="py-1 pr-2 text-left">Qty</th><th class="py-1 text-left">Notes</th></tr></thead>
                    <tbody>${animalTreatments.sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(t => `
                        <tr class="border-b"><td class="py-1 pr-2">${esc(t.date)}</td><td class="py-1 pr-2">${esc(t.name)}</td><td class="py-1 pr-2">${esc(t.quantity)}</td><td class="py-1">${esc(t.reason || '')}</td></tr>
                    `).join('')}</tbody>
                </table>
            </div>
        </div>
    ` : '';

    modalHeader.innerHTML = `<div class="flex justify-between items-center w-full">
        <div>
            <h2 class="text-3xl font-bold text-gray-800">${esc(animal.name)} <span class="font-mono text-lg text-gray-400">${esc(animal.code)}</span></h2>
            <p class="text-sm text-gray-500">${esc(animal.caseNumber) || 'No Case Number'}</p>
        </div>
        <div class="flex gap-2 flex-wrap no-print">
            <button onclick="window.print()" class="bg-gray-600 text-white px-3 py-1 rounded text-sm hover:bg-gray-700">Print</button>
            <button onclick="window.generateAdmissionReport('${animal.id}')" class="bg-purple-500 text-white px-3 py-1 rounded text-sm hover:bg-purple-600">PDF</button>
            <button onclick="window.openTreatModal('${animal.id}')" class="bg-green-500 text-white px-3 py-1 rounded text-sm hover:bg-green-600">Treat</button>
            <button onclick="window.openHospitalizeModal('${animal.id}')" class="bg-indigo-500 text-white px-3 py-1 rounded text-sm hover:bg-indigo-600">Hospitalize</button>
            <button onclick="window.openDischargeModal('${animal.id}')" class="bg-blue-500 text-white px-3 py-1 rounded text-sm hover:bg-blue-600">Discharge</button>
            <button onclick="window.openRehomeModal('${animal.id}')" class="bg-teal-500 text-white px-3 py-1 rounded text-sm hover:bg-teal-600">Rehome</button>
            <button onclick="window.openDeceasedModal('${animal.id}')" class="bg-gray-500 text-white px-3 py-1 rounded text-sm hover:bg-gray-600">Deceased</button>
            <button onclick="window.openAddEditAnimalModal('${animal.id}')" class="bg-yellow-500 text-white px-3 py-1 rounded text-sm hover:bg-yellow-600">Edit</button>
        </div>
    </div>`;
    modalBody.innerHTML = `
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
            <div>
                <img id="animalModalPic" src="${animal.picture || 'https://placehold.co/200x200/cccccc/333333?text=No+Image'}" class="w-full h-auto rounded-lg object-cover" onerror="this.onerror=null;this.src='https://placehold.co/200x200/cccccc/333333?text=No+Image';">
            </div>
            <div class="md:col-span-2 space-y-2 text-sm">
                ${renderDetail('Appointment No', animal.code)}
                ${renderDetail('Microchip No', animal.microchipNo)}
                ${renderDetail('Serial No', animal.serialNo)}
                ${renderDetail('Species', animal.species)}
                ${renderDetail('Sex', animal.sex)}
                ${renderDetail('Age', animal.age)}
                ${renderDetail('Status', animal.location)}
                ${animal.hospitalization && ['Hospitalized', 'OPD'].includes(animal.location) ? `
                    <div class="bg-indigo-50 p-3 rounded border border-indigo-100 mt-2 relative">
                        <div class="flex justify-between items-center mb-2">
                            <p class="font-semibold text-indigo-800">Current Hospitalization / OPD</p>
                            <button onclick="window.openEditHospitalizationModal('${animal.id}')" class="text-indigo-600 hover:text-indigo-800 text-xs font-bold underline flex items-center gap-1">
                                <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"></path></svg>
                                Edit Record
                            </button>
                        </div>
                        ${renderDetail('Hospital', animal.hospitalization.hospitalName)}
                        ${renderDetail('Admission Date', animal.hospitalization.admissionDate)}
                        ${renderDetail('Type', animal.hospitalization.type)}
                        ${animal.hospitalization.followUpDate ? renderDetail('Follow-Up Due', animal.hospitalization.followUpDate) : ''}
                        <div class="mt-3 pt-2 border-t border-indigo-100 flex gap-2">
                            <button onclick="window.openDischargeModal('${animal.id}')" class="bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1 rounded text-xs hover:bg-blue-200 font-semibold shadow-sm transition-colors">Discharge</button>
                            <button onclick="window.openDeceasedModal('${animal.id}')" class="bg-red-100 text-red-700 border border-red-200 px-3 py-1 rounded text-xs hover:bg-red-200 font-semibold shadow-sm transition-colors">Mark Deceased</button>
                        </div>
                    </div>
                ` : ''}
                ${animal.location === 'Rehomed' ? renderDetail('Discharge Date', animal.dischargePlan?.dischargeDate) : ''}
                ${animal.location === 'Rehomed' ? renderDetail('Destination', animal.dischargePlan?.destination) : ''}
                ${animal.location === 'Rehomed' && animal.dischargePlan?.destination === 'Rehomed' ? `
                    <div class="mt-2 p-2 bg-blue-50 border border-blue-100 rounded">
                        <p class="font-semibold text-blue-800 mb-1">New Owner Details</p>
                        ${renderDetail('Name', animal.dischargePlan?.ownerName)}
                        ${renderDetail('Contact', animal.dischargePlan?.contactNumber)}
                        ${renderDetail('Address', animal.dischargePlan?.address)}
                        ${renderDetail('ID Number', animal.dischargePlan?.idNumber)}
                    </div>
                ` : ''}
                ${deceasedInfo}
            </div>
        </div>
        ${treatmentSummary}
        <div class="space-y-2">
            <div class="border rounded-lg">
                <div class="collapsible-header bg-gray-100 p-3 font-bold" onclick="this.nextElementSibling.classList.toggle('open')">Admission Summary</div>
                <div class="collapsible-content p-3 text-sm">
                    ${renderDetail('Admitted By', animal.clientName)}
                    ${renderDetail('Sanctuary Admission', animal.admissionContext?.sanctuaryAdmissionDate || animal.admissionContext?.admissionDate)}
                    ${renderDetail('Hospital Admission', animal.admissionContext?.hospitalAdmissionDate)}
                    ${renderDetail('Reason for Admission', animal.admissionContext?.reason)}
                    ${renderDetail('Condition on Arrival', animal.admissionContext?.condition)}
                </div>
            </div>
            <div class="border rounded-lg">
                <div class="collapsible-header bg-gray-100 p-3 font-bold" onclick="this.nextElementSibling.classList.toggle('open')">Medical & Screening Details</div>
                <div class="collapsible-content p-3 text-sm">
                    <p><strong>Vaccinations:</strong> 
                        Rabies: ${animal.vaccination?.rabiesGiven ? 'â˜‘' : 'â˜'} | 
                        Parvo: ${animal.vaccination?.parvoGiven ? 'â˜‘' : 'â˜'} | 
                        DHL: ${animal.vaccination?.dhlGiven ? 'â˜‘' : 'â˜'}
                    </p>
                    <p><strong>Screenings:</strong> 
                        Amputee: ${animal.screening?.amputee || 'N/A'} | 
                        Paralysis: ${animal.screening?.paralysis || 'N/A'} | 
                        Ticks: ${animal.screening?.ticks || 'N/A'}
                    </p>
                    ${renderDetail('Current Medications', animal.medical?.medications)}
                    ${renderDetail('Castrated/Spayed', animal.screening?.castrated)}
                    ${renderDetail('Weight', animal.medical?.weight)}
                    ${renderDetail('Diet', animal.medical?.diet)}
                    ${renderDetail('Initial Vet Note', animal.medical?.initialVetNote)}
                </div>
            </div>
            <div class="border rounded-lg">
                <div class="collapsible-header bg-gray-100 p-3 font-bold" onclick="this.nextElementSibling.classList.toggle('open')">Treatment & Follow-up Log (Bi-weekly)</div>
                <div class="collapsible-content p-3">
                    <ul class="space-y-2 max-h-60 overflow-y-auto">${(animal.activityLog || []).map(log => `
                        <li class="bg-gray-50 p-3 rounded-lg text-sm">
                            <p><span class="font-semibold">${esc(log.date)} - ${esc(log.type)}:</span> ${esc(log.details)}
                            ${log.attachment ? `<a href="${log.attachment.url}" target="_blank" class="text-blue-500 ml-2">(${log.attachment.name})</a>` : ''}
                            </p>
                        </li>`).join('') || '<p class="text-gray-500">No logs yet.</p>'}
                    </ul>
                    <p class="text-xs text-gray-400 mt-2">Reminder: Bi-weekly updates are required for animals in care.</p>
                </div>
            </div>
            ${animal.location === 'Rehomed' ? `
            <div class="border rounded-lg">
                <div class="collapsible-header bg-gray-100 p-3 font-bold" onclick="this.nextElementSibling.classList.toggle('open')">Post-Rehoming Follow-up</div>
                <div class="collapsible-content p-3">
                    <table class="min-w-full bg-white text-sm">
                        <thead class="bg-gray-200"><tr><th>Date</th><th>Check Type</th><th>Outcome</th><th>Contacted By</th></tr></thead>
                        <tbody>${followUpLog}</tbody>
                    </table>
                </div>
            </div>` : ''}
            <div class="border rounded-lg">
                <div class="collapsible-header bg-gray-100 p-3 font-bold" onclick="this.nextElementSibling.classList.toggle('open')">Behavioral Assessment</div>
                <div class="collapsible-content p-3 text-sm">
                    ${renderDetail('Friendliness', animal.behavior?.friendliness)}
                    ${renderDetail('Vocalization', animal.behavior?.vocalization)}
                    ${renderDetail('Temperament', animal.behavior?.temperament)}
                    ${renderDetail('Notes', animal.behavior?.notes)}
                </div>
            </div>
            <div class="border rounded-lg">
                <div class="collapsible-header bg-gray-100 p-3 font-bold" onclick="this.nextElementSibling.classList.toggle('open')">Records & Attachments</div>
                <div class="collapsible-content p-3">
                    <ul class="space-y-2">${(animal.records || []).map(record => `
                        <li class="bg-gray-50 p-2 rounded-lg text-sm flex justify-between items-center">
                            <span><strong>${esc(record.name)}</strong> (${esc(record.date)})</span>
                            <a href="${record.url}" target="_blank" class="text-blue-500 hover:underline">View File</a>
                        </li>`).join('') || '<p class="text-gray-500">No records uploaded.</p>'}
                    </ul>
                </div>
            </div>
        </div>
    `;
    modal.classList.add('show');
}

window.openAnimalModal = openAnimalModal;

window.openAddEditAnimalModal = (animalId = null) => {
    const animal = animalId ? state.animals.find(a => a.id === animalId) : { screening: {}, vaccination: {}, admissionContext: {}, behavior: {}, medical: {} };
    const isEdit = animalId !== null;
    const isDeceased = animal && animal.location === 'Deceased';
    const deceasedWarning = isDeceased ? `<div class="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4"><strong>Warning:</strong> This animal is marked as <strong>Deceased</strong>. Changing its location status will affect report accuracy.</div>` : '';

    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-gray-800">${isEdit ? `Edit Details for ${esc(animal.name)}` : 'Admit New Animal'}</h2>`;
    modalBody.innerHTML = `
        ${deceasedWarning}
        <form id="animalForm" class="space-y-4 text-sm">
            <fieldset class="border p-4 rounded-lg"><legend class="font-bold px-2">Basic Information</legend>
                <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div class="flex flex-col items-center justify-center">
                        <img id="picturePreview" src="${animal.picture || 'https://placehold.co/150x150/e2e8f0/333333?text=Select+Image'}" alt="Animal Picture" class="w-32 h-32 rounded-lg object-cover mb-2 border">
                        <input type="file" name="pictureFile" id="pictureFile" accept="image/*" class="text-xs w-full">
                    </div>
                    <div class="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div><label class="font-semibold">Name</label><input type="text" name="name" class="w-full p-2 border rounded mt-1" value="${esc(animal.name || '')}"></div>
                        <div><label class="font-semibold">Appointment No</label><input type="text" name="code" class="w-full p-2 border rounded mt-1" value="${esc(animal.code || '')}"></div>
                        <div><label class="font-semibold">Microchip No</label><input type="text" name="microchipNo" class="w-full p-2 border rounded mt-1" value="${esc(animal.microchipNo || '')}"></div>
                        <div><label class="font-semibold">Serial No</label><input type="text" name="serialNo" class="w-full p-2 border rounded mt-1" value="${esc(animal.serialNo || '')}"></div>
                        <div><label class="font-semibold">Client Name</label><input type="text" name="clientName" class="w-full p-2 border rounded mt-1" value="${esc(animal.clientName || '')}"></div>
                        <div><label class="font-semibold">Client Contact</label><input type="text" name="clientContact" class="w-full p-2 border rounded mt-1" value="${esc(animal.clientContact || '')}"></div>
                        <div><label class="font-semibold">Animal Type</label><select name="type" class="w-full p-2 border rounded mt-1"><option value="Domestic" ${animal.type === 'Domestic' ? 'selected': ''}>Domestic</option><option value="Farm" ${animal.type === 'Farm' ? 'selected': ''}>Farm</option><option value="Wild" ${animal.type === 'Wild' ? 'selected': ''}>Wild</option></select></div>
                        <div><label class="font-semibold">Species</label><input type="text" name="species" class="w-full p-2 border rounded mt-1" value="${esc(animal.species || '')}"></div>
                        <div><label class="font-semibold">Breed</label><input type="text" name="breed" class="w-full p-2 border rounded mt-1" value="${esc(animal.breed || '')}"></div>
                        <div><label class="font-semibold">Sex</label><select name="sex" class="w-full p-2 border rounded mt-1"><option ${animal.sex==='Male'?'selected':''}>Male</option><option ${animal.sex==='Female'?'selected':''}>Female</option><option ${animal.sex==='Unknown'?'selected':''}>Unknown</option></select></div>
                        <div><label class="font-semibold">Approx. Age</label><input type="number" name="age" class="w-full p-2 border rounded mt-1" value="${animal.age || ''}"></div>
                        <div><label class="font-semibold">Color/Markings</label><input type="text" name="markings" class="w-full p-2 border rounded mt-1" value="${esc(animal.markings || '')}"></div>
                        <div><label class="font-semibold">Current Location Status</label><select name="location" id="location" class="w-full p-2 border rounded mt-1">${['Sanctuary', 'Hospitalized', 'OPD', 'Isolation Area', 'Rehomed', 'Deceased'].map(o => `<option ${animal.location === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
                    </div>
                </div>
            </fieldset>
            <fieldset class="border p-4 rounded-lg"><legend class="font-bold px-2">Rehoming / Discharge Details</legend>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div><label class="font-semibold">Discharge Date</label><input type="date" name="dischargePlan[dischargeDate]" class="w-full p-2 border rounded mt-1" value="${animal.dischargePlan?.dischargeDate || ''}"></div>
                    <div><label class="font-semibold">Destination</label><select name="dischargePlan[destination]" class="w-full p-2 border rounded mt-1"><option value="">-- Select --</option><option value="Client" ${animal.dischargePlan?.destination === 'Client' ? 'selected' : ''}>Returned to Owner / Client</option><option value="Rehomed" ${animal.dischargePlan?.destination === 'Rehomed' ? 'selected' : ''}>Rehomed (New Owner)</option><option value="Sanctuary" ${animal.dischargePlan?.destination === 'Sanctuary' ? 'selected' : ''}>Return to Sanctuary</option></select></div>
                    <div><label class="font-semibold">New Owner Name</label><input type="text" name="dischargePlan[ownerName]" class="w-full p-2 border rounded mt-1" value="${esc(animal.dischargePlan?.ownerName || '')}"></div>
                    <div><label class="font-semibold">Contact Number</label><input type="text" name="dischargePlan[contactNumber]" class="w-full p-2 border rounded mt-1" value="${esc(animal.dischargePlan?.contactNumber || '')}"></div>
                    <div class="md:col-span-2"><label class="font-semibold">Address</label><input type="text" name="dischargePlan[address]" class="w-full p-2 border rounded mt-1" value="${esc(animal.dischargePlan?.address || '')}"></div>
                    <div><label class="font-semibold">ID Number</label><input type="text" name="dischargePlan[idNumber]" class="w-full p-2 border rounded mt-1" value="${esc(animal.dischargePlan?.idNumber || '')}"></div>
                    <div class="md:col-span-2"><label class="font-semibold">Notes</label><input type="text" name="dischargePlan[notes]" class="w-full p-2 border rounded mt-1" value="${esc(animal.dischargePlan?.notes || '')}"></div>
                </div>
            </fieldset>
            <fieldset class="border p-4 rounded-lg"><legend class="font-bold px-2">Admission Summary</legend>
                <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div><label class="font-semibold">Admission Date - Sanctuary</label><input type="date" name="admissionContext[sanctuaryAdmissionDate]" class="w-full p-2 border rounded mt-1" value="${animal.admissionContext?.sanctuaryAdmissionDate || animal.admissionContext?.admissionDate || today()}"></div>
                    <div><label class="font-semibold">Admission Date - Hospital</label><input type="date" name="admissionContext[hospitalAdmissionDate]" class="w-full p-2 border rounded mt-1" value="${animal.admissionContext?.hospitalAdmissionDate || ''}"></div>
                    <div><label class="font-semibold">Condition on Arrival</label><select name="admissionContext[condition]" class="w-full p-2 border rounded mt-1"><option ${animal.admissionContext?.condition==='Critical'?'selected':''}>Critical</option><option ${animal.admissionContext?.condition==='Stable'?'selected':''}>Stable</option><option ${animal.admissionContext?.condition==='Recovering'?'selected':''}>Recovering</option></select></div>
                    <div class="md:col-span-3"><label class="font-semibold">Reason for Admission</label><textarea name="admissionContext[reason]" class="w-full p-2 border rounded mt-1">${esc(animal.admissionContext?.reason || '')}</textarea></div>
                </div>
            </fieldset>
            <fieldset class="border p-4 rounded-lg"><legend class="font-bold px-2">Medical Details</legend>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div class="md:col-span-2"><label>Current Medications</label><textarea name="medical[medications]" class="w-full p-2 border rounded mt-1">${esc(animal.medical?.medications || '')}</textarea></div>
                    <div><label>Weight (e.g., 15 kg)</label><input name="medical[weight]" type="text" class="w-full p-2 border rounded mt-1" value="${esc(animal.medical?.weight || '')}"></div>
                    <div><label>Diet</label><input name="medical[diet]" type="text" class="w-full p-2 border rounded mt-1" value="${esc(animal.medical?.diet || '')}"></div>
                </div>
            </fieldset>
            <fieldset class="border p-4 rounded-lg"><legend class="font-bold px-2">Health & Screening</legend>
                <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div><label>Amputee</label><select name="screening[amputee]" class="w-full p-2 border rounded mt-1"><option ${animal.screening?.amputee==='No'?'selected':''}>No</option><option ${animal.screening?.amputee==='Yes'?'selected':''}>Yes</option></select></div>
                    <div><label>Paralysis</label><select name="screening[paralysis]" class="w-full p-2 border rounded mt-1"><option ${animal.screening?.paralysis==='No'?'selected':''}>No</option><option ${animal.screening?.paralysis==='Yes'?'selected':''}>Yes</option></select></div>
                    <div><label>Ticks</label><select name="screening[ticks]" class="w-full p-2 border rounded mt-1"><option ${animal.screening?.ticks==='None'?'selected':''}>None</option><option ${animal.screening?.ticks==='Treated'?'selected':''}>Treated</option><option ${animal.screening?.ticks==='Severe'?'selected':''}>Severe</option></select></div>
                    <div><label>Castrated/Spayed</label><select name="screening[castrated]" class="w-full p-2 border rounded mt-1"><option ${animal.screening?.castrated==='No'?'selected':''}>No</option><option ${animal.screening?.castrated==='Yes'?'selected':''}>Yes</option></select></div>
                </div>
            </fieldset>
            <fieldset class="border p-4 rounded-lg"><legend class="font-bold px-2">Vaccination History</legend>
                <div class="grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-2 items-center">
                    <label class="font-semibold">Rabies</label>
                    <input type="date" name="vaccination[rabiesDate]" class="p-2 border rounded" value="${animal.vaccination?.rabiesDate || ''}">
                    <label class="flex items-center"><input type="checkbox" name="vaccination[rabiesGiven]" class="h-4 w-4" ${animal.vaccination?.rabiesGiven ? 'checked' : ''}> <span class="ml-2">Given</span></label>
                    <label class="font-semibold">Parvo</label>
                    <input type="date" name="vaccination[parvoDate]" class="p-2 border rounded" value="${animal.vaccination?.parvoDate || ''}">
                    <label class="flex items-center"><input type="checkbox" name="vaccination[parvoGiven]" class="h-4 w-4" ${animal.vaccination?.parvoGiven ? 'checked' : ''}> <span class="ml-2">Given</span></label>
                    <label class="font-semibold">DHL</label>
                    <input type="date" name="vaccination[dhlDate]" class="p-2 border rounded" value="${animal.vaccination?.dhlDate || ''}">
                    <label class="flex items-center"><input type="checkbox" name="vaccination[dhlGiven]" class="h-4 w-4" ${animal.vaccination?.dhlGiven ? 'checked' : ''}> <span class="ml-2">Given</span></label>
                </div>
            </fieldset>
            <fieldset class="border p-4 rounded-lg"><legend class="font-bold px-2">Behavioral Assessment</legend>
                <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div><label class="font-semibold">Friendliness</label><select name="behavior[friendliness]" class="w-full p-2 border rounded mt-1"><option ${animal.behavior?.friendliness === 'Friendly' ? 'selected' : ''}>Friendly</option><option ${animal.behavior?.friendliness === 'Shy' ? 'selected' : ''}>Shy</option><option ${animal.behavior?.friendliness === 'Aggressive' ? 'selected' : ''}>Aggressive</option></select></div>
                    <div><label class="font-semibold">Vocalization</label><select name="behavior[vocalization]" class="w-full p-2 border rounded mt-1"><option ${animal.behavior?.vocalization === 'Quiet' ? 'selected' : ''}>Quiet</option><option ${animal.behavior?.vocalization === 'Moderate' ? 'selected' : ''}>Moderate</option><option ${animal.behavior?.vocalization === 'Loud' ? 'selected' : ''}>Loud</option></select></div>
                    <div><label class="font-semibold">Temperament</label><select name="behavior[temperament]" class="w-full p-2 border rounded mt-1"><option ${animal.behavior?.temperament === 'Calm' ? 'selected' : ''}>Calm</option><option ${animal.behavior?.temperament === 'Anxious' ? 'selected' : ''}>Anxious</option><option ${animal.behavior?.temperament === 'Playful' ? 'selected' : ''}>Playful</option></select></div>
                    <div class="md:col-span-3"><label class="font-semibold">Notes</label><textarea name="behavior[notes]" class="w-full p-2 border rounded mt-1">${esc(animal.behavior?.notes || '')}</textarea></div>
                </div>
            </fieldset>
            <fieldset class="border p-4 rounded-lg"><legend class="font-bold px-2">Initial Vet Evaluation</legend>
                <div><label class="font-semibold">Note Text</label><textarea name="medical[initialVetNote]" class="w-full p-2 border rounded mt-1">${esc(animal.medical?.initialVetNote || '')}</textarea></div>
                <div class="mt-4"><label class="block font-semibold">Upload Initial Vet Report File (PDF/Image)</label><input type="file" name="initialVetNoteFile" class="w-full p-1 border rounded mt-1 text-xs">${isEdit ? '<p class="text-xs text-gray-500 mt-1">Uploading a new file will replace any existing "Initial Vet Report".</p>' : ''}</div>
            </fieldset>
            ${isEdit ? `
            <fieldset class="border p-4 rounded-lg"><legend class="font-bold px-2">Post-Rehoming Follow-up</legend>
                <div id="followUpsList">${(animal.followUps||[]).map((f, i) => `
                    <div class="bg-gray-100 p-2 rounded mb-2"><p><strong>${esc(f.date)} (${esc(f.checkType)}):</strong> ${esc(f.outcome)} - by ${esc(f.contactedBy)}</p></div>
                `).join('')}</div>
                <div class="grid grid-cols-2 md:grid-cols-4 gap-2 items-end">
                    <input type="date" id="followUpDate" class="p-2 border rounded" value="${today()}">
                    <input type="text" id="followUpType" class="p-2 border rounded" placeholder="Phone check/Home visit">
                    <input type="text" id="followUpOutcome" class="p-2 border rounded" placeholder="Outcome">
                    <input type="text" id="followUpContact" class="p-2 border rounded" placeholder="Contacted By">
                </div>
                <button type="button" onclick="window.addFollowUp('${animalId}')" class="bg-blue-500 text-white px-3 py-1 mt-2 rounded text-xs">Add Follow-up</button>
            </fieldset>
            <fieldset class="border p-4 rounded-lg"><legend class="font-bold px-2">Records & Attachments</legend>
                <p class="text-xs text-gray-500 mb-2">Categories: Vaccination Card, Adoption Agreement, Medical Photos, etc.</p>
                <div id="existing-records-list" class="space-y-2 mb-4">
                    <ul class="space-y-2">${(animal.records || []).map(r => `
                        <li class="bg-gray-100 p-2 rounded flex justify-between">
                            <span>${esc(r.name)} (${esc(r.date)})</span>
                            <div><a href="${r.url}" target="_blank" class="text-blue-500 mr-2">View</a>
                            <button type="button" onclick="window.confirmDeleteRecord('${animalId}','${r.url}','${esc(r.name)}')" class="text-red-500">Delete</button></div>
                        </li>`).join('')}
                    </ul>
                </div>
                <div class="bg-gray-50 p-3 rounded-lg mt-4">
                    <h4 class="font-semibold mb-2">Upload New Record</h4>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                        <div><label class="block">Record Name</label><input type="text" id="newRecordName" class="w-full p-2 border rounded mt-1"></div>
                        <div><label class="block">File</label><input type="file" id="newRecordFile" class="w-full p-1 border rounded mt-1 text-xs"></div>
                    </div>
                </div>
            </fieldset>` : ''}
            <div class="flex justify-between items-center">
                <div>${isEdit ? `<button type="button" onclick="window.confirmDeleteAnimal('${animalId}')" class="bg-red-600 text-white px-4 py-2 rounded hover:bg-red-700">Delete Record</button>` : ''}</div>
                <button type="button" id="saveAnimalBtn" onclick="window.saveAnimal('${animalId || ''}')" class="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600 flex items-center justify-center">Save Changes</button>
            </div>
        </form>`;

    const pictureInput = modalBody.querySelector('#pictureFile');
    const picturePreview = modalBody.querySelector('#picturePreview');
    if (pictureInput && picturePreview) {
        pictureInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                if (!validateFileSize(file)) { e.target.value = ''; return; }
                const reader = new FileReader();
                reader.onload = (event) => { picturePreview.src = event.target.result; };
                reader.readAsDataURL(file);
            }
        });
    }
    modal.classList.add('show');
};

window.addFollowUp = async (animalId) => {
    const date = document.getElementById('followUpDate').value;
    const type = document.getElementById('followUpType').value;
    const outcome = document.getElementById('followUpOutcome').value;
    const contact = document.getElementById('followUpContact').value;
    if (!date || !type || !outcome || !contact) { return showAppAlert('Missing Info', 'Please fill all follow-up fields.'); }
    const animalRef = doc(db, "users", state.userId, "animals", animalId);
    const animalDoc = await getDoc(animalRef);
    const animalData = animalDoc.data();
    const newFollowUp = { date, checkType: type, outcome, contactedBy: contact };
    const updatedFollowUps = [...(animalData.followUps || []), newFollowUp];
    await updateDoc(animalRef, { followUps: updatedFollowUps });
    window.openAddEditAnimalModal(animalId);
};

window.saveAnimal = async (animalId) => {
    const saveBtn = document.getElementById('saveAnimalBtn');
    if (!saveBtn) return;
    const originalBtnContent = saveBtn.innerHTML;
    saveBtn.disabled = true;
    saveBtn.innerHTML = `<svg class="spinner w-5 h-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg> Saving...`;
    try {
        if (!state.userId) throw new Error('You must be logged in to save data.');
        const form = document.getElementById('animalForm');
        const isEdit = animalId !== null && animalId !== '';
        const animalData = {};
        new FormData(form).forEach((value, key) => {
            if (key === 'pictureFile' || key === 'initialVetNoteFile') return;
            if (key.includes('[')) {
                const keys = key.replace(/\]/g, '').split('[');
                let current = animalData;
                keys.forEach((k, i) => {
                    if (i === keys.length - 1) { current[k] = value; }
                    else { current[k] = current[k] || {}; current = current[k]; }
                });
            } else {
                animalData[key] = value;
            }
        });
        animalData.vaccination = animalData.vaccination || {};
        animalData.vaccination.rabiesGiven = form.querySelector('[name="vaccination[rabiesGiven]"]').checked;
        animalData.vaccination.parvoGiven = form.querySelector('[name="vaccination[parvoGiven]"]').checked;
        animalData.vaccination.dhlGiven = form.querySelector('[name="vaccination[dhlGiven]"]').checked;

        let docId = animalId;
        if (isEdit) {
            await updateDoc(doc(db, "users", state.userId, "animals", docId), animalData);
        } else {
            animalData.caseNumber = `CASE-${Date.now()}`;
            animalData.activityLog = [{ date: today(), type: "Admission", details: "Animal admitted to the system." }];
            const newAnimalRef = await addDoc(collection(db, "users", state.userId, "animals"), animalData);
            docId = newAnimalRef.id;
        }

        const pictureFile = form.querySelector('[name="pictureFile"]')?.files?.[0];
        if (pictureFile) {
            saveBtn.innerHTML = '...Uploading Picture...';
            const base64 = await fileToBase64(pictureFile);
            const ext = pictureFile.name.split('.').pop() || 'jpg';
            const url = await uploadFile(base64, `animals/${docId}/profile.${ext}`);
            if (url) await updateDoc(doc(db, "users", state.userId, "animals", docId), { picture: url });
        }

        const initialVetNoteFile = form.querySelector('[name="initialVetNoteFile"]')?.files?.[0];
        if (docId && initialVetNoteFile) {
            saveBtn.innerHTML = '...Uploading Vet Report...';
            if (!validateFileSize(initialVetNoteFile)) throw new Error('Vet report file is too large.');
            const base64 = await fileToBase64(initialVetNoteFile);
            const contentType = initialVetNoteFile.type;
            const fileUrl = await uploadFile(base64, `animals/${docId}/records/initialVetReport_${Date.now()}_${initialVetNoteFile.name}`, contentType);
            const animalRef = doc(db, "users", state.userId, "animals", docId);
            const animalDoc = await getDoc(animalRef);
            const currentAnimalData = animalDoc.data();
            const newRecord = { name: "Initial Vet Report", date: today(), url: fileUrl };
            const otherRecords = (currentAnimalData.records || []).filter(r => r.name !== "Initial Vet Report");
            await updateDoc(animalRef, { records: [newRecord, ...otherRecords] });
        }

        const recordName = document.getElementById('newRecordName')?.value;
        const recordFile = document.getElementById('newRecordFile')?.files?.[0];
        if (docId && recordName && recordFile) {
            saveBtn.innerHTML = '...Uploading Record...';
            if (!validateFileSize(recordFile)) throw new Error('Record file is too large.');
            const base64 = await fileToBase64(recordFile);
            const semi = base64.indexOf(';');
            const contentType = semi > 5 ? base64.slice(5, semi) : undefined;
            const fileUrl = await uploadFile(base64, `animals/${docId}/records/${Date.now()}_${recordFile.name}`, contentType);
            const animalRef = doc(db, "users", state.userId, "animals", docId);
            const animalDoc = await getDoc(animalRef);
            const currentAnimalData = animalDoc.data();
            const newRecord = { name: recordName, date: today(), url: fileUrl };
            await updateDoc(animalRef, { records: [newRecord, ...(currentAnimalData.records || [])] });
            await addActivityLog(docId, "Record Added", `Uploaded new record: ${recordName}`);
        }

        if (isEdit) {
            await addActivityLog(docId, "Update", "Animal details updated.");
        }
        closeAppModal();
    } catch (error) {
        console.error("Error saving animal: ", error);
        showAppAlert('Save Failed', error.message);
    } finally {
        saveBtn.disabled = false;
        saveBtn.innerHTML = originalBtnContent;
    }
};

window.confirmDeleteRecord = (animalId, recordUrl, recordName) => {
    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-red-600">Confirm Record Deletion</h2>`;
    modalBody.innerHTML = `<p>Are you sure you want to delete the record "<strong>${esc(recordName)}</strong>"? This is permanent.</p>
        <div class="flex justify-end gap-4 mt-4">
            <button onclick="window.openAddEditAnimalModal('${animalId}')" class="bg-gray-500 text-white px-4 py-2 rounded">Cancel</button>
            <button onclick="window.deleteAnimalRecord('${animalId}', '${recordUrl}')" class="bg-red-600 text-white px-4 py-2 rounded">Yes, Delete</button>
        </div>`;
    modal.classList.add('show');
};

window.deleteAnimalRecord = async (animalId, recordUrl) => {
    try {
        if (!state.userId) throw new Error("Not logged in.");
        const animalRef = doc(db, "users", state.userId, "animals", animalId);
        const animalDoc = await getDoc(animalRef);
        const animalData = animalDoc.data();
        if (!animalData || !animalData.records) throw new Error("Animal or records not found.");
        const recordToDelete = animalData.records.find(r => r.url === recordUrl);
        const updatedRecords = animalData.records.filter(r => r.url !== recordUrl);
        await updateDoc(animalRef, { records: updatedRecords });
        await addActivityLog(animalId, "Record Deleted", `Deleted record: ${recordToDelete ? esc(recordToDelete.name) : 'an unnamed record'}`);
        window.openAddEditAnimalModal(animalId);
    } catch (error) {
        console.error("Error deleting record:", error);
        handleFirestoreError(error, "deleting animal record");
    }
};

window.confirmDeleteAnimal = (animalId) => {
    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-red-600">Confirm Deletion</h2>`;
    modalBody.innerHTML = `<p>Are you sure you want to delete this animal's record? This action will archive the record and it can be found under the 'Deleted' filter. It will not be permanently removed.</p>
        <div class="flex justify-end gap-4 mt-4">
            <button onclick="window.closeAppModal()" class="bg-gray-500 text-white px-4 py-2 rounded">Cancel</button>
            <button onclick="window.deleteAnimal('${animalId}')" class="bg-red-600 text-white px-4 py-2 rounded">Yes, Delete</button>
        </div>`;
    modal.classList.add('show');
};

window.deleteAnimal = async (animalId) => {
    try {
        const animalRef = doc(db, "users", state.userId, "animals", animalId);
        await updateDoc(animalRef, { status: 'deleted', location: 'Deleted' });
        await addActivityLog(animalId, "Deleted", "Animal record was deleted/archived.");
        closeAppModal();
    } catch (error) {
        console.error("Error deleting animal record:", error);
        handleFirestoreError(error, "deleting animal");
    }
};

window.confirmDeleteItem = (moduleId, itemId) => {
    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-red-600">Confirm Delete</h2>`;
    modalBody.innerHTML = `<p>This will permanently delete this ${moduleId.slice(0, -1)} record.</p>
        <div class="flex justify-end gap-2 mt-4">
            <button onclick="window.closeAppModal()" class="bg-gray-500 text-white px-4 py-2 rounded">Cancel</button>
            <button onclick="window.deleteItem('${moduleId}','${itemId}')" class="bg-red-600 text-white px-4 py-2 rounded">Delete</button>
        </div>`;
    modal.classList.add('show');
};

window.deleteItem = async (moduleId, itemId) => {
    try {
        const { deleteDoc, doc, db } = await import('./db.js');
        await deleteDoc(doc(db, "users", state.userId, moduleId, itemId));
        showAppAlert('Deleted', 'Record removed.');
    } catch (e) {
        console.error(e);
        handleFirestoreError(e, `deleting ${moduleId}`);
    }
};

window.openHospitalizeModal = (animalId) => {
    const animal = state.animals.find(a => a.id === animalId);
    if (!animal) return showAppAlert('Not Found', 'Could not find this animal.');
    const existingHospitals = [...new Set(state.animals.map(a => a.hospitalization?.hospitalName).filter(Boolean))];
    const hospitalOptions = existingHospitals.map(h => `<option value="${esc(h)}">${esc(h)}</option>`).join('');

    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-gray-800">Admit to Hospital: ${esc(animal.name)} <span class="text-gray-500 font-mono">${esc(animal.code)}</span></h2>`;
    modalBody.innerHTML = `
        <form id="hospitalizeForm" class="space-y-4 text-sm">
            <div><label class="block font-semibold">Select Hospital</label>
                <select id="hospSelect" class="w-full p-2 border rounded" onchange="document.getElementById('newHospDiv').style.display = this.value === 'NEW' ? 'block' : 'none'">
                    <option value="">-- Choose Hospital --</option>
                    ${hospitalOptions}
                    <option value="NEW" class="font-bold text-blue-600">+ Add New Hospital</option>
                </select>
            </div>
            <div id="newHospDiv" style="display:none;"><label class="block font-semibold">New Hospital Name</label><input id="newHospName" type="text" class="w-full p-2 border rounded" placeholder="Enter hospital name"></div>
            <div><label class="block font-semibold">Date of Admission/Treatment</label><input id="hospDate" type="date" class="w-full p-2 border rounded" value="${today()}"></div>
            <div><label class="block font-semibold">Treatment Type</label>
                <select id="hospType" class="w-full p-2 border rounded" onchange="document.getElementById('followUpDiv').style.display = this.value === 'Hospitalized' ? 'block' : 'none'">
                    <option value="OPD">OPD (Outpatient)</option>
                    <option value="Hospitalized">Hospitalized (Inpatient)</option>
                </select>
            </div>
            <div id="followUpDiv" style="display:none;"><label class="block font-semibold">Follow-up Date</label><input id="hospFollowUpDate" type="date" class="w-full p-2 border rounded"><p class="text-xs text-gray-500 mt-1">You will be reminded 2 days prior to this date.</p></div>
            <div><label class="block font-semibold">Notes / Reason (optional)</label><textarea id="hospNotes" class="w-full p-2 border rounded"></textarea></div>
            <div class="flex justify-end gap-2">
                <button type="button" class="bg-gray-500 text-white px-4 py-2 rounded" onclick="window.closeAppModal()">Cancel</button>
                <button type="button" class="bg-indigo-600 text-white px-4 py-2 rounded" onclick="window.performHospitalization('${animalId}')">Confirm Admission</button>
            </div>
        </form>`;
    modal.classList.add('show');
};

window.performHospitalization = async (animalId) => {
    try {
        const animal = state.animals.find(a => a.id === animalId);
        if (!animal) return showAppAlert('Not Found', 'Could not find this animal.');
        const hospSelect = document.getElementById('hospSelect').value;
        const newHospName = document.getElementById('newHospName').value.trim();
        const hospName = hospSelect === 'NEW' ? newHospName : hospSelect;
        const type = document.getElementById('hospType').value;
        const date = document.getElementById('hospDate').value || today();
        const followUpDate = document.getElementById('hospFollowUpDate').value;
        const notes = document.getElementById('hospNotes').value.trim();
        if (!hospName) return showAppAlert('Invalid', 'Please select or enter a hospital name.');
        if (type === 'Hospitalized' && !followUpDate) return showAppAlert('Invalid', 'Please provide a follow-up date for hospitalized animals.');
        const hospitalizationData = { hospitalName: hospName, admissionDate: date, type };
        if (type === 'Hospitalized') hospitalizationData.followUpDate = followUpDate;
        await updateDoc(doc(db, "users", state.userId, "animals", animalId), { location: type, hospitalization: hospitalizationData });
        await addActivityLog(animalId, 'Hospital Admission', `Admitted to ${hospName} for ${type}. ${notes ? 'Notes: ' + notes : ''}${type === 'Hospitalized' ? ' (Follow-up: ' + followUpDate + ')' : ''}`, null, date);
        showAppAlert('Success', `Animal successfully admitted to ${hospName} as ${type}.`);
    } catch (e) {
        console.error(e);
        handleFirestoreError(e, 'performing hospitalization');
    }
};

window.openEditHospitalizationModal = (animalId) => {
    const animal = state.animals.find(a => a.id === animalId);
    if (!animal || !animal.hospitalization) return showAppAlert('Not Found', 'Could not find hospitalization record.');
    const hosp = animal.hospitalization;
    const existingHospitals = [...new Set(state.animals.map(a => a.hospitalization?.hospitalName).filter(Boolean))];
    const hasCurrentHosp = existingHospitals.includes(hosp.hospitalName);
    let hospitalOptions = existingHospitals.map(h => `<option value="${esc(h)}" ${h === hosp.hospitalName ? 'selected' : ''}>${esc(h)}</option>`).join('');

    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-gray-800">Edit Hospitalization</h2>`;
    modalBody.innerHTML = `
        <form id="editHospitalizeForm" class="space-y-4 text-sm">
            <div><label class="block font-semibold">Select Hospital</label>
                <select id="editHospSelect" class="w-full p-2 border rounded" onchange="document.getElementById('editNewHospDiv').style.display = this.value === 'NEW' ? 'block' : 'none'">
                    ${!hasCurrentHosp && hosp.hospitalName ? `<option value="${esc(hosp.hospitalName)}" selected>${esc(hosp.hospitalName)}</option>` : ''}
                    ${hospitalOptions}
                    <option value="NEW" class="font-bold text-blue-600">+ Add New Hospital</option>
                </select>
            </div>
            <div id="editNewHospDiv" style="display:none;"><label class="block font-semibold">New Hospital Name</label><input id="editNewHospName" type="text" class="w-full p-2 border rounded"></div>
            <div><label class="block font-semibold">Date of Admission/Treatment</label><input id="editHospDate" type="date" class="w-full p-2 border rounded" value="${hosp.admissionDate || today()}"></div>
            <div><label class="block font-semibold">Treatment Type</label>
                <select id="editHospType" class="w-full p-2 border rounded" onchange="document.getElementById('editFollowUpDiv').style.display = this.value === 'Hospitalized' ? 'block' : 'none'">
                    <option value="OPD" ${hosp.type === 'OPD' ? 'selected' : ''}>OPD (Outpatient)</option>
                    <option value="Hospitalized" ${hosp.type === 'Hospitalized' ? 'selected' : ''}>Hospitalized (Inpatient)</option>
                </select>
            </div>
            <div id="editFollowUpDiv" style="display: ${hosp.type === 'Hospitalized' ? 'block' : 'none'};"><label class="block font-semibold">Follow-up Date</label><input id="editHospFollowUpDate" type="date" class="w-full p-2 border rounded" value="${hosp.followUpDate || ''}"></div>
            <div class="flex justify-end gap-2">
                <button type="button" class="bg-gray-500 text-white px-4 py-2 rounded" onclick="window.openAnimalModal('${animalId}')">Back</button>
                <button type="button" class="bg-indigo-600 text-white px-4 py-2 rounded" onclick="window.saveEditHospitalization('${animalId}')">Save Changes</button>
            </div>
        </form>`;
    modal.classList.add('show');
};

window.saveEditHospitalization = async (animalId) => {
    try {
        const animal = state.animals.find(a => a.id === animalId);
        if (!animal) return showAppAlert('Not Found', 'Could not find this animal.');
        const hospSelect = document.getElementById('editHospSelect').value;
        const newHospName = document.getElementById('editNewHospName').value.trim();
        const hospName = hospSelect === 'NEW' ? newHospName : hospSelect;
        const type = document.getElementById('editHospType').value;
        const date = document.getElementById('editHospDate').value || today();
        const followUpDate = document.getElementById('editHospFollowUpDate').value;
        if (!hospName) return showAppAlert('Invalid', 'Please select or enter a hospital name.');
        if (type === 'Hospitalized' && !followUpDate) return showAppAlert('Invalid', 'Please provide a follow-up date for hospitalized animals.');
        const hospitalizationData = { hospitalName: hospName, admissionDate: date, type };
        if (type === 'Hospitalized') hospitalizationData.followUpDate = followUpDate;
        await updateDoc(doc(db, "users", state.userId, "animals", animalId), { location: type, hospitalization: hospitalizationData });
        await addActivityLog(animalId, 'Hospitalization Updated', `Updated record: ${hospName}, ${type}${type === 'Hospitalized' ? ' (Follow-up: ' + followUpDate + ')' : ''}`);
        window.openAnimalModal(animalId);
    } catch (e) {
        console.error(e);
        handleFirestoreError(e, 'updating hospitalization');
    }
};

window.openTreatModal = (animalId) => {
    const animal = state.animals.find(a => a.id === animalId);
    if (!animal) return showAppAlert('Not Found', 'Could not find this animal.');
    const selectable = (state.stock || []).filter(s => (Number(s.quantity) || 0) > 0);
    const options = selectable.map(s => `<option value="${s.id}" data-unit="${esc(s.unit)}" data-max="${esc(s.quantity)}">${esc(s.name)} (Available: ${esc(s.quantity)} ${esc(s.unit)})</option>`).join('');

    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-gray-800">Treat: ${esc(animal.name)} <span class="text-gray-500 font-mono">${esc(animal.code)}</span></h2>`;
    modalBody.innerHTML = `
        <form id="treatForm" class="space-y-4 text-sm">
            <div><label class="block font-semibold">Select Stock Item</label><select id="treatStockId" class="w-full p-2 border rounded">${options || '<option disabled>No stock available</option>'}</select></div>
            <div><label class="block font-semibold">Quantity</label><input id="treatQty" type="number" min="1" class="w-full p-2 border rounded"><p id="treatMaxHint" class="text-xs text-gray-500 mt-1"></p></div>
            <div><label class="block font-semibold">Treatment Date</label><input id="treatDate" type="date" class="w-full p-2 border rounded" value="${today()}"></div>
            <div><label class="block font-semibold">Notes (optional)</label><input id="treatNote" type="text" class="w-full p-2 border rounded"></div>
            <div class="flex justify-end gap-2">
                <button type="button" class="bg-gray-500 text-white px-4 py-2 rounded" onclick="window.closeAppModal()">Cancel</button>
                <button type="button" class="bg-green-600 text-white px-4 py-2 rounded" onclick="window.performTreatment('${animalId}')">Give Item</button>
            </div>
        </form>`;

    const stockSel = modalBody.querySelector('#treatStockId');
    const qtyInput = modalBody.querySelector('#treatQty');
    const maxHint = modalBody.querySelector('#treatMaxHint');
    const updateMax = () => {
        const opt = stockSel.options[stockSel.selectedIndex];
        const max = Number(opt?.dataset?.max || 0);
        const unit = opt?.dataset?.unit || '';
        qtyInput.max = String(max);
        maxHint.textContent = max ? `Max available: ${max} ${unit}` : '';
    };
    stockSel?.addEventListener('change', updateMax);
    updateMax();
    modal.classList.add('show');
};

window.performTreatment = async (animalId) => {
    try {
        const animal = state.animals.find(a => a.id === animalId);
        if (!animal) return showAppAlert('Not Found', 'Could not find this animal.');
        const stockId = document.getElementById('treatStockId')?.value;
        const qty = Number(document.getElementById('treatQty')?.value || 0);
        const note = String(document.getElementById('treatNote')?.value || '').trim();
        if (!stockId) return showAppAlert('Invalid', 'Please select a stock item.');
        if (!Number.isFinite(qty) || qty <= 0) return showAppAlert('Invalid', 'Please enter a valid quantity.');
        const item = (state.stock || []).find(s => s.id === stockId);
        if (!item) return showAppAlert('Not Found', 'Selected stock item not found.');
        const currentQty = Number(item.quantity || 0);
        if (qty > currentQty) return showAppAlert('Insufficient Stock', `Only ${currentQty} ${item.unit || ''} available.`);
        const newQty = Math.max(0, currentQty - qty);
        await updateDoc(doc(db, "users", state.userId, "stock", stockId), { quantity: newQty });
        const treatmentDate = document.getElementById('treatDate')?.value || today();
        await addStockHistory(stockId, 'Consumed', qty, `Treatment for ${animal.name} (${animal.code || ''})` + (note ? ` - ${note}` : ''), treatmentDate, animalId, animal.name);
        await addActivityLog(animalId, 'Treatment', `Given ${qty} ${item.unit || ''} of ${item.name}` + (note ? ` - ${note}` : ''), null, treatmentDate);
        showAppAlert('Success', `Treatment recorded. ${item.name}: ${qty} ${item.unit || ''} used. Remaining ${newQty}.`);
    } catch (e) {
        console.error(e);
        handleFirestoreError(e, 'performing treatment');
    }
};

window.openRehomeModal = (animalId) => {
    const animal = state.animals.find(a => a.id === animalId);
    if (!animal) return showAppAlert('Not Found', 'Could not find this animal.');
    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-gray-800">Rehome: ${esc(animal.name)}</h2>`;
    modalBody.innerHTML = `
        <form id="rehomeForm" class="space-y-4 text-sm">
            <div><label class="block font-semibold">Rehoming Date</label><input id="rehomeDate" type="date" class="w-full p-2 border rounded" value="${today()}"></div>
            <div class="space-y-4 p-4 border rounded bg-gray-50">
                <h3 class="font-bold text-gray-700">New Owner Details</h3>
                <div><label class="block font-semibold">Name</label><input id="rehomedOwnerName" type="text" class="w-full p-2 border rounded" value="${esc(animal.dischargePlan?.ownerName || '')}"></div>
                <div><label class="block font-semibold">Contact Number</label><input id="rehomedContactNumber" type="text" class="w-full p-2 border rounded" value="${esc(animal.dischargePlan?.contactNumber || '')}"></div>
                <div><label class="block font-semibold">Address</label><input id="rehomedAddress" type="text" class="w-full p-2 border rounded" value="${esc(animal.dischargePlan?.address || '')}"></div>
                <div><label class="block font-semibold">ID Number</label><input id="rehomedIdNumber" type="text" class="w-full p-2 border rounded" value="${esc(animal.dischargePlan?.idNumber || '')}"></div>
            </div>
            <div><label class="block font-semibold">Notes (optional)</label><input id="rehomeNotes" type="text" class="w-full p-2 border rounded"></div>
            <div class="flex justify-end gap-2">
                <button type="button" class="bg-gray-500 text-white px-4 py-2 rounded" onclick="window.openAnimalModal('${animalId}')">Cancel</button>
                <button type="button" class="bg-teal-600 text-white px-4 py-2 rounded" onclick="window.performRehome('${animalId}')">Confirm Rehome</button>
            </div>
        </form>`;
    modal.classList.add('show');
};

window.performRehome = async (animalId) => {
    try {
        const animal = state.animals.find(a => a.id === animalId);
        if (!animal) return showAppAlert('Not Found', 'Could not find this animal.');
        const date = document.getElementById('rehomeDate')?.value || today();
        const notes = String(document.getElementById('rehomeNotes')?.value || '').trim();
        const ownerName = document.getElementById('rehomedOwnerName')?.value || '';
        const contactNumber = document.getElementById('rehomedContactNumber')?.value || '';
        const address = document.getElementById('rehomedAddress')?.value || '';
        const idNumber = document.getElementById('rehomedIdNumber')?.value || '';
        let hospitalizationData = animal.hospitalization || {};
        if (hospitalizationData.followUpDate) hospitalizationData.followUpDate = '';
        hospitalizationData.dischargeDate = date;
        await updateDoc(doc(db, "users", state.userId, "animals", animalId), {
            location: 'Rehomed', hospitalization: hospitalizationData,
            dischargePlan: { ...(animal.dischargePlan || {}), dischargeDate: date, destination: 'Rehomed', returnedToOwner: 'No', notes, ownerName, contactNumber, address, idNumber }
        });
        await addActivityLog(animalId, 'Rehomed', `Rehomed to ${ownerName}. ${notes}`, null, date);
        showAppAlert('Success', 'Animal rehomed and record updated.');
    } catch (e) {
        console.error(e);
        handleFirestoreError(e, 'performing rehome');
    }
};

window.openDischargeModal = (animalId) => {
    const animal = state.animals.find(a => a.id === animalId);
    if (!animal) return showAppAlert('Not Found', 'Could not find this animal.');
    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-gray-800">Discharge: ${esc(animal.name)}</h2>`;
    modalBody.innerHTML = `
        <form id="dischargeForm" class="space-y-4 text-sm">
            <div><label class="block font-semibold">Discharge Date</label><input id="dischargeDate" type="date" class="w-full p-2 border rounded" value="${today()}"></div>
            <div><label class="block font-semibold">Discharge Destination</label>
                <select id="dischargeDestination" class="w-full p-2 border rounded">
                    <option value="Client">Returned to Owner / Client</option>
                    <option value="Sanctuary">Return to Sanctuary</option>
                </select>
            </div>
            <div><label class="block font-semibold">Notes (optional)</label><input id="dischargeNotes" type="text" class="w-full p-2 border rounded"></div>
            <div class="flex justify-end gap-2">
                <button type="button" class="bg-gray-500 text-white px-4 py-2 rounded" onclick="window.openAnimalModal('${animalId}')">Cancel</button>
                <button type="button" class="bg-blue-600 text-white px-4 py-2 rounded" onclick="window.performDischarge('${animalId}')">Confirm Discharge</button>
            </div>
        </form>`;
    modal.classList.add('show');
};

window.performDischarge = async (animalId) => {
    try {
        const animal = state.animals.find(a => a.id === animalId);
        if (!animal) return showAppAlert('Not Found', 'Could not find this animal.');
        const date = document.getElementById('dischargeDate')?.value || today();
        const dest = document.getElementById('dischargeDestination')?.value || 'Client';
        const notes = String(document.getElementById('dischargeNotes')?.value || '').trim();
        let newLocation = 'Rehomed';
        if (dest === 'Sanctuary') newLocation = 'Sanctuary';
        let hospitalizationData = animal.hospitalization || {};
        if (hospitalizationData.followUpDate) hospitalizationData.followUpDate = '';
        hospitalizationData.dischargeDate = date;
        await updateDoc(doc(db, "users", state.userId, "animals", animalId), {
            location: newLocation, hospitalization: hospitalizationData,
            dischargePlan: { ...(animal.dischargePlan || {}), dischargeDate: date, destination: dest, returnedToOwner: dest === 'Client' ? 'Yes' : 'No', notes }
        });
        await addActivityLog(animalId, 'Discharged', `Discharged to: ${dest}. ${notes}`, null, date);
        showAppAlert('Success', 'Animal discharged and record updated.');
    } catch (e) {
        console.error(e);
        handleFirestoreError(e, 'performing discharge');
    }
};

window.openDeceasedModal = (animalId) => {
    const animal = state.animals.find(a => a.id === animalId);
    if (!animal) return showAppAlert('Not Found', 'Could not find this animal.');
    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-red-600">Mark Deceased: ${esc(animal.name)}</h2>`;
    modalBody.innerHTML = `
        <form id="deceasedForm" class="space-y-4 text-sm">
            <div><label class="block font-semibold">Date of Death</label><input id="deceasedDate" type="date" class="w-full p-2 border rounded" value="${today()}" required></div>
            <div><label class="block font-semibold">Cause of Death</label><input id="deceasedCause" type="text" class="w-full p-2 border rounded" required></div>
            <div><label class="block font-semibold">Reported By</label><select id="deceasedReportedBy" class="w-full p-2 border rounded"><option>Vet</option><option>Volunteer</option><option>Staff</option></select></div>
            <div><label class="block font-semibold">Verified By (Vet)</label><input id="deceasedVerifiedBy" type="text" class="w-full p-2 border rounded"></div>
            <div><label class="block font-semibold">Notes / Description</label><textarea id="deceasedNotes" class="w-full p-2 border rounded"></textarea></div>
            <div><label class="block font-semibold">Attachment (optional)</label><input id="deceasedAttachment" type="file" class="w-full text-xs"></div>
            <div class="flex justify-end gap-2">
                <button type="button" class="bg-gray-500 text-white px-4 py-2 rounded" onclick="window.openAnimalModal('${animalId}')">Cancel</button>
                <button type="button" class="bg-gray-800 text-white px-4 py-2 rounded" onclick="window.performMarkDeceased('${animalId}')">Confirm</button>
            </div>
        </form>`;
    modal.classList.add('show');
};

window.performMarkDeceased = async (animalId) => {
    try {
        const animal = state.animals.find(a => a.id === animalId);
        if (!animal) return showAppAlert('Not Found', 'Could not find this animal.');
        const deceasedData = {
            date: document.getElementById('deceasedDate')?.value || today(),
            cause: document.getElementById('deceasedCause')?.value || 'Unknown',
            reportedBy: document.getElementById('deceasedReportedBy')?.value || 'Unknown',
            verifiedBy: document.getElementById('deceasedVerifiedBy')?.value || '',
            notes: document.getElementById('deceasedNotes')?.value || ''
        };
        const attachmentFile = document.getElementById('deceasedAttachment')?.files[0];
        if (attachmentFile) {
            if (!validateFileSize(attachmentFile)) return;
            const base64 = await fileToBase64(attachmentFile);
            const url = await uploadFile(base64, `animals/${animalId}/deceased_${attachmentFile.name}`);
            deceasedData.attachmentUrl = url;
        }
        let hospitalizationData = animal.hospitalization || {};
        if (hospitalizationData.followUpDate) hospitalizationData.followUpDate = '';
        await updateDoc(doc(db, "users", state.userId, "animals", animalId), {
            location: 'Deceased', status: 'deceased_record', hospitalization: hospitalizationData, deceased: deceasedData
        });
        await addActivityLog(animalId, 'Deceased', `Date: ${deceasedData.date}. Cause: ${deceasedData.cause}`, null, deceasedData.date);
        showAppAlert('Updated', 'Animal marked as deceased.');
    } catch (e) {
        console.error(e);
        handleFirestoreError(e, 'marking deceased');
    }
};

window.generateAdmissionReport = (animalId) => {
    const animal = state.animals.find(a => a.id === animalId);
    if (!animal) return showAppAlert('Not Found', 'Could not find this animal.');

    const doc = new jsPDF({ unit: 'pt' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 40;
    let y = 0;
    const FONT_LG = 16;
    const FONT_MD = 12;
    const FONT_SM = 10;
    const LINE_HEIGHT = 15;

    doc.setFontSize(FONT_LG);
    doc.setFont('helvetica', 'bold');
    doc.text('Animal Admission Report', margin, y += 50);
    doc.setFontSize(FONT_MD);
    doc.setFont('helvetica', 'normal');
    doc.text(`${animal.name || 'Unnamed'} (${animal.code || 'No Appt No'})`, margin, y += 20);
    doc.setDrawColor(200);
    doc.line(margin, y + 5, pageWidth - margin, y + 5);
    y += 25;

    const col1X = margin;
    const col2X = pageWidth / 2;
    const writeDetail = (label, value, x, yPos) => {
        if (value) {
            doc.setFont('helvetica', 'bold');
            doc.text(`${label}:`, x, yPos);
            doc.setFont('helvetica', 'normal');
            doc.text(String(value), x + 95, yPos);
        }
        return value ? LINE_HEIGHT : 0;
    };

    let yCol1 = y;
    let yCol2 = y;

    yCol1 += writeDetail('Appointment No', animal.code, col1X, yCol1);
    yCol1 += writeDetail('Microchip No', animal.microchipNo, col1X, yCol1);
    yCol1 += writeDetail('Serial No', animal.serialNo, col1X, yCol1);
    yCol1 += writeDetail('Species', animal.species, col1X, yCol1);
    yCol1 += writeDetail('Breed', animal.breed, col1X, yCol1);
    yCol1 += writeDetail('Sex', animal.sex, col1X, yCol1);
    yCol1 += writeDetail('Approx. Age', animal.age, col1X, yCol1);
    yCol1 += writeDetail('Client Name', animal.clientName, col1X, yCol1);

    yCol2 += writeDetail('Status', animal.location, col2X, yCol2);
    yCol2 += writeDetail('Sanctuary Admission', animal.admissionContext?.sanctuaryAdmissionDate || animal.admissionContext?.admissionDate, col2X, yCol2);
    yCol2 += writeDetail('Hospital Admission', animal.admissionContext?.hospitalAdmissionDate, col2X, yCol2);
    yCol2 += writeDetail('Markings', animal.markings, col2X, yCol2);
    yCol2 += writeDetail('Client Contact', animal.clientContact, col2X, yCol2);
    if (animal.location === 'Rehomed') {
        yCol2 += writeDetail('Destination', animal.dischargePlan?.destination, col2X, yCol2);
        if (animal.dischargePlan?.destination === 'Rehomed') {
            yCol2 += writeDetail('New Owner', animal.dischargePlan?.ownerName, col2X, yCol2);
            yCol2 += writeDetail('Owner Contact', animal.dischargePlan?.contactNumber, col2X, yCol2);
            yCol2 += writeDetail('Rehomed Address', animal.dischargePlan?.address, col2X, yCol2);
        }
    }

    y = Math.max(yCol1, yCol2) + 10;

    const addSection = (title, body, addPageBreak = false) => {
        if (addPageBreak || y + 100 > doc.internal.pageSize.getHeight()) { doc.addPage(); y = margin; }
        doc.setFontSize(FONT_MD);
        doc.setFont('helvetica', 'bold');
        doc.text(title, margin, y);
        doc.autoTable({ startY: y + 5, body: body, theme: 'grid', styles: { fontSize: FONT_SM, cellPadding: 3 }, columnStyles: { 0: { fontStyle: 'bold', cellWidth: 150 } }, margin: { left: margin, right: margin } });
        y = doc.lastAutoTable.finalY + 20;
    };

    addSection('Admission Summary', [
        ['Admitted By', animal.clientName || 'N/A'],
        ['Sanctuary Admission', animal.admissionContext?.sanctuaryAdmissionDate || animal.admissionContext?.admissionDate || 'N/A'],
        ['Hospital Admission', animal.admissionContext?.hospitalAdmissionDate || 'N/A'],
        ['Reason for Admission', animal.admissionContext?.reason || 'N/A'],
        ['Condition on Arrival', animal.admissionContext?.condition || 'N/A'],
    ]);

    const getVaccineText = (name) => {
        const given = animal.vaccination?.[`${name.toLowerCase()}Given`];
        const date = animal.vaccination?.[`${name.toLowerCase()}Date`];
        return `${name}: ${given ? `Yes${date ? ` (${date})` : ''}` : 'No'}`;
    };

    addSection('Medical & Health Summary', [
        ['Current Medications', animal.medical?.medications || 'N/A'],
        ['Weight', animal.medical?.weight || 'N/A'],
        ['Diet', animal.medical?.diet || 'N/A'],
        ['Castrated/Spayed', animal.screening?.castrated || 'N/A'],
        ['Screening', `Amputee: ${animal.screening?.amputee || 'N/A'}, Paralysis: ${animal.screening?.paralysis || 'N/A'}, Ticks: ${animal.screening?.ticks || 'N/A'}`],
        ['Vaccinations', `${getVaccineText('Rabies')}, ${getVaccineText('Parvo')}, ${getVaccineText('DHL')}`]
    ], true);

    const initialVetReportFile = (animal.records || []).find(r => r.name === 'Initial Vet Report');
    const vetEvalBody = [['Notes', animal.medical?.initialVetNote || 'N/A']];
    if (initialVetReportFile) {
        vetEvalBody.push(['File', { content: 'View Report', url: initialVetReportFile.url }]);
    } else {
        vetEvalBody.push(['File', 'Not uploaded']);
    }

    doc.setFontSize(FONT_MD);
    doc.setFont('helvetica', 'bold');
    doc.text('Initial Vet Evaluation', margin, y);
    doc.autoTable({
        startY: y + 5, body: vetEvalBody.map(row => [row[0], typeof row[1] === 'object' ? row[1].content : row[1]]),
        theme: 'grid', styles: { fontSize: FONT_SM, cellPadding: 3 }, columnStyles: { 0: { fontStyle: 'bold', cellWidth: 150 } },
        didDrawCell: (data) => {
            const cellData = vetEvalBody[data.row.index][data.column.index];
            if (typeof cellData === 'object' && cellData.url) doc.link(data.cell.x, data.cell.y, data.cell.width, data.cell.height, { url: cellData.url });
        },
        margin: { left: margin, right: margin }
    });
    y = doc.lastAutoTable.finalY + 20;

    addSection('Behavioral Assessment', [
        ['Friendliness', animal.behavior?.friendliness || 'N/A'],
        ['Vocalization', animal.behavior?.vocalization || 'N/A'],
        ['Temperament', animal.behavior?.temperament || 'N/A'],
        ['Notes', animal.behavior?.notes || 'N/A']
    ]);

    const recordsBody = (animal.records || []).filter(r => r.name !== 'Initial Vet Report').map(r => [r.name, r.date, { content: 'View File', url: r.url }]);
    if (animal.picture) recordsBody.unshift(['Profile Picture', '-', { content: 'View Image', url: animal.picture }]);

    if (recordsBody.length > 0) {
        doc.setFontSize(FONT_MD);
        doc.setFont('helvetica', 'bold');
        doc.text('Other Records & Attachments', margin, y);
        doc.autoTable({
            startY: y + 5, head: [['Record Name', 'Date', 'Link']], body: recordsBody.map(row => [row[0], row[1], row[2].content]),
            theme: 'grid', styles: { fontSize: FONT_SM, cellPadding: 3 },
            didDrawCell: (data) => {
                const record = recordsBody[data.row.index];
                if (data.column.index === 2 && record && record[2].url) doc.link(data.cell.x, data.cell.y, data.cell.width, data.cell.height, { url: record[2].url });
            },
            margin: { left: margin, right: margin }
        });
        y = doc.lastAutoTable.finalY + 20;
    }

    const logBody = (animal.activityLog || []).map(log => [log.date, log.type, log.details]);
    if (logBody.length > 0) {
        if (y + 100 > doc.internal.pageSize.getHeight()) { doc.addPage(); y = margin; }
        doc.setFontSize(FONT_MD);
        doc.setFont('helvetica', 'bold');
        doc.text('Treatment & Follow-up Log', margin, y);
        doc.autoTable({ startY: y + 5, head: [['Date', 'Type/Note', 'Details']], body: logBody, theme: 'grid', styles: { fontSize: FONT_SM, cellPadding: 3 }, margin: { left: margin, right: margin } });
    }

    doc.save(`Admission_Report_${(animal.name || 'Animal').replace(/\s+/g, '_')}_${animal.code || ''}.pdf`);
};

export { addActivityLog, setupAnimalDashboard, renderAnimalGrid, openAnimalModal };









