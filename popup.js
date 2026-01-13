// DOM elements
const extensionToggle = document.getElementById('extensionToggle');
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const footerText = document.getElementById('footerText');

// Auth elements
const authSection = document.getElementById('authSection');
const mainSection = document.getElementById('mainSection');
const subscriptionKeyInput = document.getElementById('subscriptionKey');
const verifyKeyBtn = document.getElementById('verifyKeyBtn');
const logoutBtn = document.getElementById('logoutBtn');
const randomizeBtn = document.getElementById('randomizeBtn');

// Feedback buttons
const statusValidBtn = document.getElementById('statusValid');
const statusExpiredBtn = document.getElementById('statusExpired');
const statusLockedBtn = document.getElementById('statusLocked');
const statusPaymentBtn = document.getElementById('statusPayment');

// History modal elements
const historyModal = document.getElementById('historyModal');
const historyBtn = document.getElementById('historyBtn');
const closeHistoryBtn = document.getElementById('closeHistoryBtn');
const historyList = document.getElementById('historyList');

// Update overlay elements
const updateOverlay = document.getElementById('updateOverlay');
const currentVersionSpan = document.getElementById('currentVersion');
const latestVersionSpan = document.getElementById('latestVersion');


// Initialize popup
document.addEventListener('DOMContentLoaded', () => {
  
    checkAuthentication();
    setupEventListeners();
});

// Check Authentication & State
function checkAuthentication() {
    chrome.runtime.sendMessage({ action: 'getStatus' }, (response) => {
        if (response?.isAuthenticated) {
            showMainUI(response.subscriptionKey || 'Active');
            updateUI(response);
        } else {
            showAuthUI();
        }
    });
}

// Setup event listeners
function setupEventListeners() {
    // Extension toggle
    extensionToggle.addEventListener('change', (e) => {
        const enabled = e.target.checked;
        chrome.runtime.sendMessage({ action: 'toggleExtension', enabled }, (response) => {
            if (response?.success) updateStatusIndicator(enabled);
        });
    });

    // Authentication Logic
    verifyKeyBtn.addEventListener('click', () => {
        const key = subscriptionKeyInput.value.trim();
        if (!key) return showStatus('Enter a key', 'error');

        verifyKeyBtn.disabled = true;
        verifyKeyBtn.textContent = 'Verifying...';

        chrome.runtime.sendMessage({ action: 'verifyKey', key }, (res) => {
            verifyKeyBtn.disabled = false;
            verifyKeyBtn.textContent = 'Activate Extension';
            if (res.success) {
                showMainUI(key);
                showStatus('Key Activated!', 'success');
            } else {
                showStatus(res.error || 'Failed', 'error');
            }
        });
    });

    logoutBtn.addEventListener('click', () => {
        if (!confirm('Logout?')) return;
        chrome.runtime.sendMessage({ action: 'logout' }, () => {
            showAuthUI();
        });
    });

    // Randomize Account Logic
    randomizeBtn.addEventListener('click', () => {
        randomizeBtn.disabled = true;
        randomizeBtn.textContent = 'Finding account...';

        chrome.runtime.sendMessage({ action: 'randomizeAccount' }, (res) => {
            randomizeBtn.disabled = false;
            randomizeBtn.textContent = '🎲 Randomize Account';

            if (res && res.success) {
                showStatus('New account activated! 🎉', 'success');
            } else {
                showStatus(res.error || 'Failed to randomize', 'error');
            }
        });
    });

    // History Modal Logic
    historyBtn.addEventListener('click', () => {
        historyModal.style.display = 'flex';
        loadHistory();
    });

    closeHistoryBtn.addEventListener('click', () => {
        historyModal.style.display = 'none';
    });

    // Close modal on background click
    historyModal.addEventListener('click', (e) => {
        if (e.target === historyModal) {
            historyModal.style.display = 'none';
        }
    });

    // Feedback Logic
    statusValidBtn.addEventListener('click', () => showStatus('Recorded!', 'success'));
    statusExpiredBtn.addEventListener('click', () => showStatus('Recorded!', 'success'));
    statusLockedBtn.addEventListener('click', () => showStatus('Recorded!', 'success'));
    statusPaymentBtn.addEventListener('click', () => showStatus('Recorded!', 'success'));
}


function showAuthUI() {
    authSection.style.display = 'block';
    mainSection.style.display = 'none';
}

function showMainUI(key) {
    authSection.style.display = 'none';
    mainSection.style.display = 'block';
}

// Load account history
function loadHistory() {
    historyList.innerHTML = '<p class="loading-text">Loading...</p>';

    chrome.runtime.sendMessage({ action: 'getAccountHistory' }, (res) => {
        if (!res || !res.success) {
            historyList.innerHTML = '<p class="empty-text">Failed to load history</p>';
            return;
        }

        const history = res.history || [];
        const currentId = res.currentAccountId;

        if (history.length === 0) {
            historyList.innerHTML = '<p class="empty-text">No history yet</p>';
            return;
        }

        historyList.innerHTML = history.map((id, index) => {
            const isCurrent = id === currentId;
            // Simple mask: e.g. "abc***@mail.com"
            let shortId = id;
            if (id.includes('@')) {
                const [u, d] = id.split('@');
                shortId = (u.length > 3 ? u.substring(0, 3) : u) + '****@' + d;
            } else if (id.length > 20) {
                shortId = id.substring(0, 20) + '...';
            }

            return `
                <div class="history-item ${isCurrent ? 'current' : ''}">
                    <span class="history-index">#${index + 1}</span>
                    <span class="history-id">${shortId}</span>
                    ${isCurrent ? '<span class="current-badge">Active</span>' : ''}
                </div>
            `;
        }).join('');
    });
}

function showStatus(msg, type) {
    footerText.textContent = msg;
    footerText.style.color = type === 'error' ? '#ef4444' : '#10b981';
    setTimeout(() => {
        footerText.textContent = 'Ready';
        footerText.style.color = '#64748b';
    }, 3000);
}

function updateUI(status) {
    extensionToggle.checked = status.extensionEnabled;
    updateStatusIndicator(status.extensionEnabled);
}

function updateStatusIndicator(enabled) {
    statusDot.className = `status-dot ${enabled ? 'active' : 'inactive'}`;
    statusText.textContent = enabled ? 'Active' : 'Disabled';
}




