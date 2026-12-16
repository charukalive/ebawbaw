import { db, doc, updateDoc, getDoc } from './db.js';
import state from './state.js';
import { esc, today } from './utils.js';
import { modal, modalHeader, modalBody, closeAppModal, showAppAlert, handleFirestoreError } from './ui.js';

window.openAddVehicleActivityModal = () => {
    const vehicleOptions = state.vehicles
        .filter(v => v.type === 'Vehicle')
        .map(v => `<option value="${v.id}">${esc(v.name)} (${esc(v.registrationNumber)})</option>`).join('');

    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-gray-800">Add Vehicle Activity</h2>`;
    modalBody.innerHTML = `
        <form id="vehicleActivityForm" class="space-y-4 text-sm">
            <div><label class="font-semibold">Select Vehicle</label>
                <select name="vehicleId" class="w-full p-2 border rounded mt-1" required>
                    <option value="">-- Choose a Vehicle --</option>
                    ${vehicleOptions}
                </select>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label class="font-semibold">Activity Type</label>
                    <select name="type" class="w-full p-2 border rounded mt-1">
                        <option>Daily Mileage</option>
                        <option>Fueling</option>
                        <optgroup label="Maintenance">
                            <option>Battery Replacement</option>
                            <option>Brake Check</option>
                            <option>Tire Replacement</option>
                            <option>Air Filter Change</option>
                            <option>Wiper Blade Change</option>
                            <option>Radiator/AC Service</option>
                        </optgroup>
                        <optgroup label="Services">
                            <option>Full Service</option>
                            <option>Oil Change</option>
                        </optgroup>
                        <option>Other</option>
                    </select>
                </div>
                <div><label class="font-semibold">Date</label><input name="date" type="date" class="w-full p-2 border rounded mt-1" value="${today()}"></div>
            </div>
            <fieldset class="border p-4 rounded-lg"><legend class="font-bold px-2">Mileage</legend>
                <div><label class="font-semibold">Day's Mileage (km)</label><input name="dayMileage" type="number" min="0" class="w-full p-2 border rounded mt-1"></div>
            </fieldset>
            <fieldset class="border p-4 rounded-lg"><legend class="font-bold px-2">Fuel</legend>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div><label class="font-semibold">Fuel Cost (Rs.)</label><input name="fuelCost" type="number" min="0" class="w-full p-2 border rounded mt-1"></div>
                    <div><label class="font-semibold">Fuel Litres</label><input name="fuelLitres" type="number" min="0" step="0.01" class="w-full p-2 border rounded mt-1"></div>
                </div>
            </fieldset>
            <div><label class="font-semibold">Notes / Details</label><textarea name="notes" class="w-full p-2 border rounded mt-1"></textarea></div>
            <div class="flex justify-end gap-2">
                <button type="button" class="bg-gray-500 text-white px-4 py-2 rounded" onclick="window.closeAppModal()">Cancel</button>
                <button type="button" class="bg-green-600 text-white px-4 py-2 rounded" onclick="window.saveVehicleActivity()">Save Activity</button>
            </div>
        </form>`;
    modal.classList.add('show');
};

window.saveVehicleActivity = async () => {
    try {
        const form = document.getElementById('vehicleActivityForm');
        const vehicleId = form.querySelector('[name="vehicleId"]').value;
        if (!vehicleId) return showAppAlert('Error', 'Please select a vehicle.');
        const vehicleRef = doc(db, "users", state.userId, "vehicles", vehicleId);
        const vehicleDoc = await getDoc(vehicleRef);
        const vehicleData = vehicleDoc.data();

        const dayMileage = Number(form.querySelector('[name="dayMileage"]').value) || 0;
        const fuelCost = Number(form.querySelector('[name="fuelCost"]').value) || 0;
        const newTotalMileage = (Number(vehicleData.mileage) || 0) + dayMileage;
        const newTotalFuelCost = (Number(vehicleData.totalFuelCost) || 0) + fuelCost;

        const newActivity = {
            date: form.querySelector('[name="date"]').value || today(),
            type: form.querySelector('[name="type"]').value,
            dayMileage: dayMileage,
            fuelCost: fuelCost,
            fuelLitres: Number(form.querySelector('[name="fuelLitres"]').value) || 0,
            notes: form.querySelector('[name="notes"]').value || '',
            mileageBefore: vehicleData.mileage || 0,
            mileageAfter: newTotalMileage
        };

        const updatedActivityLog = [newActivity, ...(vehicleData.activityLog || [])];
        await updateDoc(vehicleRef, { mileage: newTotalMileage, totalFuelCost: newTotalFuelCost, activityLog: updatedActivityLog });
        showAppAlert('Success', 'Vehicle activity has been logged.');
        closeAppModal();
    } catch (e) {
        console.error('Error saving vehicle activity:', e);
        handleFirestoreError(e, 'saving vehicle activity');
    }
};

window.openVehicleLogModal = (vehicleId) => {
    const vehicle = state.vehicles.find(v => v.id === vehicleId);
    if (!vehicle) return showAppAlert('Not Found', 'Could not find this vehicle.');

    const logRows = (vehicle.activityLog || []).map(log => `
        <tr class="border-b">
            <td class="py-2 px-3">${esc(log.date)}</td>
            <td class="py-2 px-3">${esc(log.type)}</td>
            <td class="py-2 px-3">${esc(log.dayMileage)} km</td>
            <td class="py-2 px-3">Rs. ${esc(log.fuelCost)}</td>
            <td class="py-2 px-3">${esc(log.fuelLitres)} L</td>
            <td class="py-2 px-3">${esc(log.notes)}</td>
        </tr>
    `).join('') || `<tr><td colspan="6" class="py-4 text-center text-gray-500">No activity log yet.</td></tr>`;

    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-gray-800">Activity Log: ${esc(vehicle.name)}</h2>`;
    modalBody.innerHTML = `
        <div class="overflow-x-auto">
            <table class="min-w-full bg-white text-sm">
                <thead class="bg-gray-200">
                    <tr><th class="py-2 px-3 text-left">Date</th><th class="py-2 px-3 text-left">Type</th><th class="py-2 px-3 text-left">Mileage Added</th><th class="py-2 px-3 text-left">Fuel Cost</th><th class="py-2 px-3 text-left">Fuel Litres</th><th class="py-2 px-3 text-left">Notes</th></tr>
                </thead>
                <tbody>${logRows}</tbody>
            </table>
        </div>`;
    modal.classList.add('show');
};
