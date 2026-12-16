import state from './state.js';
import { esc } from './utils.js';
import { modal, modalHeader, modalBody, closeAppModal } from './ui.js';
import { openAnimalModal } from './animals.js';

function updateNotifications() {
    const badge = document.getElementById('notification-badge');
    if (!badge) return;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const upcomingFollowUps = state.animals.filter(a => {
        if (a.location !== 'Hospitalized' || !a.hospitalization?.followUpDate) return false;
        const followUpDate = new Date(a.hospitalization.followUpDate);
        followUpDate.setHours(0, 0, 0, 0);
        const diffDays = (followUpDate - now) / (1000 * 60 * 60 * 24);
        return diffDays <= 2;
    });
    if (upcomingFollowUps.length > 0) {
        badge.textContent = upcomingFollowUps.length;
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
}

window.openNotificationsModal = () => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const upcomingFollowUps = state.animals.filter(a => {
        if (a.location !== 'Hospitalized' || !a.hospitalization?.followUpDate) return false;
        const followUpDate = new Date(a.hospitalization.followUpDate);
        followUpDate.setHours(0, 0, 0, 0);
        const diffDays = (followUpDate - now) / (1000 * 60 * 60 * 24);
        return diffDays <= 2;
    }).sort((a, b) => new Date(a.hospitalization.followUpDate) - new Date(b.hospitalization.followUpDate));

    const listHtml = upcomingFollowUps.length === 0
        ? `<p class="text-gray-500 text-center py-4">No upcoming hospital follow-ups.</p>`
        : upcomingFollowUps.map(a => {
            const fDate = new Date(a.hospitalization.followUpDate);
            fDate.setHours(0, 0, 0, 0);
            const diffDays = (fDate - now) / (1000 * 60 * 60 * 24);
            let colorClass = 'text-green-600';
            let text = `In ${diffDays} day(s)`;
            if (diffDays === 0) { colorClass = 'text-yellow-600'; text = 'Today'; }
            else if (diffDays < 0) { colorClass = 'text-red-600'; text = `Overdue by ${Math.abs(diffDays)} day(s)`; }
            return `
            <div class="flex justify-between items-center p-3 border-b hover:bg-gray-50">
                <div>
                    <p class="font-bold text-gray-800">${esc(a.name)} <span class="text-xs text-gray-500 font-mono">(${esc(a.code)})</span></p>
                    <p class="text-sm text-gray-600">${esc(a.hospitalization.hospitalName)} - Follow-up: <span class="font-bold ${colorClass}">${esc(a.hospitalization.followUpDate)} (${text})</span></p>
                </div>
                <button onclick="window.openAnimalModal('${a.id}')" class="text-blue-500 hover:text-blue-700 text-sm font-semibold border border-blue-500 px-3 py-1 rounded">View Record</button>
            </div>`;
        }).join('');

    modalHeader.innerHTML = `<h2 class="text-2xl font-bold text-gray-800 flex items-center gap-2"><svg class="w-6 h-6 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path></svg> Upcoming Follow-ups</h2>`;
    modalBody.innerHTML = `<div class="max-h-96 overflow-y-auto">${listHtml}</div>`;
    modal.classList.add('show');
};

export { updateNotifications };
