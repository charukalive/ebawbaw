import { esc } from './utils.js';

function getHRFormFields(item) {
    return `
        <div class="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><label class="font-semibold">Name</label><input name="name" class="w-full p-2 border rounded mt-1" value="${esc(item.name || '')}"></div>
            <div><label class="font-semibold">Role</label><input name="role" class="w-full p-2 border rounded mt-1" value="${esc(item.role || '')}"></div>
            <div><label class="font-semibold">Contact No.</label><input name="contact" class="w-full p-2 border rounded mt-1" value="${esc(item.contact || '')}"></div>
            <div><label class="font-semibold">Emergency Contact</label><input name="emergencyContact" class="w-full p-2 border rounded mt-1" value="${esc(item.emergencyContact || '')}"></div>
            <div class="md:col-span-2"><label class="font-semibold">Address</label><input name="address" class="w-full p-2 border rounded mt-1" value="${esc(item.address || '')}"></div>
            <div><label class="font-semibold">ID Number</label><input name="idNumber" class="w-full p-2 border rounded mt-1" value="${esc(item.idNumber || '')}"></div>
            <div><label class="font-semibold">Date Joined</label><input name="joinDate" type="date" class="w-full p-2 border rounded mt-1" value="${item.joinDate || ''}"></div>
            <div><label class="font-semibold">Status</label>
                <select name="status" class="w-full p-2 border rounded mt-1">
                    <option ${item.status === 'Active' ? 'selected' : ''}>Active</option>
                    <option ${item.status === 'On Leave' ? 'selected' : ''}>On Leave</option>
                </select>
            </div>
        </div>`;
}

export { getHRFormFields };
