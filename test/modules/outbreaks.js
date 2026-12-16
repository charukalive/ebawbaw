import state from './state.js';
import { esc } from './utils.js';

function renderOutbreakTicker() {
    const container = document.getElementById('outbreak-ticker-container');
    if (!container) return;
    const activeOutbreaks = state.outbreaks.filter(o => o.status === 'Active');
    const containedOutbreaks = state.outbreaks.filter(o => o.status === 'Contained');
    if (activeOutbreaks.length > 0) {
        const messages = activeOutbreaks.map(o => `ACTIVE OUTBREAK: ${esc(o.disease)} reported on ${esc(o.date)}.`).join(' --- ');
        container.innerHTML = `<div class="news-ticker" style="background-color: #b91c1c;"><p>${messages}</p></div>`;
    } else if (containedOutbreaks.length > 0) {
        const messages = containedOutbreaks.map(o => `CONTAINED OUTBREAK: ${esc(o.disease)} reported on ${esc(o.date)}.`).join(' --- ');
        container.innerHTML = `<div class="news-ticker" style="background-color: #d97706;"><p>${messages}</p></div>`;
    } else {
        container.innerHTML = `<div class="news-ticker" style="background-color: #166534;"><p>No active outbreaks reported at this time.</p></div>`;
    }
}

export { renderOutbreakTicker };
