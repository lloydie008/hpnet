// ============================================================================
// PHCorner Netflix Extension - Session Monitor (Background Service)
// ============================================================================
// This file contains ADDITIVE ONLY background session monitoring.
// NO EXISTING CODE IS MODIFIED. Runs independently as a service worker.
// ============================================================================

// Supabase Configuration
// IMPORTANT: Replace these with your actual Supabase project credentials
const SUPABASE_URL = 'https://byofgjkhzbeswmzyujdl.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_50sRfbGMydG5jfhZFe__AA_gPyAIREw';
// ============================================================================
// Configuration
// ============================================================================

const MONITOR_CONFIG = {
  enabled: true,
  checkInterval: 30 * 1000, // 30 seconds (was 5 minutes)
  enableLogging: true,
  retryOnError: true,
  maxRetries: 3,
  initialCheckDelay: 10 * 1000 // 10 seconds after activation
};

// ============================================================================
// State Management
// ============================================================================

let monitorInterval = null;
let isMonitoring = false;
let consecutiveErrors = 0;

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Safe logger that only logs if enabled
 */
function log(...args) {
  if (MONITOR_CONFIG.enableLogging) {
    console.log('[Session Monitor]', ...args);
  }
}

/**
 * Make a safe Supabase API request
 * @param {string} endpoint - API endpoint path
 * @param {object} options - Fetch options
 * @returns {Promise<object|null>} Response data or null on error
 */
async function supabaseRequest(endpoint, options = {}) {
  try {
    const url = `${SUPABASE_URL}/rest/v1/${endpoint}`;
    const headers = {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      'Prefer': 'return=representation',
      ...options.headers
    };

    const response = await fetch(url, {
      ...options,
      headers,
      signal: AbortSignal.timeout(10000) // 10 second timeout
    });

    if (!response.ok) {
      log('Supabase request failed:', response.status, response.statusText);
      return null;
    }

    const data = await response.json();
    return data;
  } catch (error) {
    log('Supabase request error:', error.message);
    return null;
  }
}

// ============================================================================
// Session Verification Functions
// ============================================================================

/**
 * Check if user code still exists and is enabled
 * @param {string} userCode - User code to verify
 * @returns {Promise<boolean>} True if valid and enabled, false otherwise
 */
async function checkUserCodeStatus(userCode) {
  try {
    const data = await supabaseRequest(
      `user_codes?code=eq.${encodeURIComponent(userCode)}&select=enabled,expires_at`,
      { method: 'GET' }
    );

    if (!data || data.length === 0) {
      log('User code not found in database:', userCode);
      return false;
    }

    const codeData = data[0];
    const isEnabled = codeData.enabled === true;
    
    // Check if code is expired
    if (codeData.expires_at) {
      const expirationDate = new Date(codeData.expires_at);
      const now = new Date();
      
      if (expirationDate <= now) {
        log('User code has expired on:', expirationDate.toISOString());
        return false;
      }
      
      log('User code expires on:', expirationDate.toISOString());
    }
    
    log('User code status - exists:', true, 'enabled:', isEnabled);
    return isEnabled;

  } catch (error) {
    log('Error checking user code status:', error);
    // Fail open: if we can't check, assume it's still valid
    return true;
  }
}

/**
 * Update session last_active timestamp
 * @param {string} userCode - User code
 * @param {string} deviceId - Device ID
 * @returns {Promise<boolean>} True if successful
 */
async function updateSessionActivity(userCode, deviceId) {
  try {
    const sessionData = {
      user_code: userCode,
      device_id: deviceId,
      last_active: new Date().toISOString()
    };

    const data = await supabaseRequest(
      'user_sessions',
      {
        method: 'POST',
        headers: {
          'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify(sessionData)
      }
    );

    if (data) {
      log('Session activity updated successfully');
      return true;
    }

    return false;
  } catch (error) {
    log('Error updating session activity:', error);
    return false;
  }
}

/**
 * Main session verification function
 * Checks if the current session is still valid
 * @returns {Promise<boolean>} True if session is valid, false if should logout
 */
async function verifySessionStillValid() {
  try {
    log('Starting session verification');

    // Get stored credentials
    const result = await new Promise((resolve) => {
      chrome.storage.local.get(['deviceId', 'subscriptionKey', 'userCode'], resolve);
    });

    const { deviceId, subscriptionKey, userCode } = result;

    // If no credentials stored, nothing to verify
    if (!deviceId || !subscriptionKey || !userCode) {
      log('No active session found');
      return true;
    }

    log('Verifying session for user code:', userCode);

    // Check if user code is still valid and enabled
    const isValid = await checkUserCodeStatus(userCode);

    if (!isValid) {
      log('User code is no longer valid or has been disabled');
      return false;
    }

    // Update session activity
    await updateSessionActivity(userCode, deviceId);

    log('Session verification passed');
    consecutiveErrors = 0; // Reset error counter on success
    return true;

  } catch (error) {
    log('Error during session verification:', error);
    consecutiveErrors++;

    // If too many consecutive errors, fail safe and allow continued use
    if (consecutiveErrors >= MONITOR_CONFIG.maxRetries) {
      log('Too many consecutive errors, failing safe (allowing continued use)');
      consecutiveErrors = 0; // Reset counter
      return true;
    }

    // Otherwise, assume session is still valid (fail open)
    return true;
  }
}

// ============================================================================
// Logout Functions
// ============================================================================

/**
 * Perform silent logout when session is invalidated
 * Clears storage and notifies user
 */
async function performSilentLogout() {
  try {
    log('Performing silent logout');

    // Clear ALL storage to ensure complete logout
    await new Promise((resolve) => {
      chrome.storage.local.clear(() => {
        log('All chrome storage cleared');
        resolve();
      });
    });

    // Send message to background script to perform full logout
    try {
      chrome.runtime.sendMessage({ action: 'logout' }, (response) => {
        log('Logout message sent to background script');
      });
    } catch (error) {
      log('Error sending logout message:', error);
    }

    // Show notification to user
    try {
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon48.png',
        title: 'PHCorner Netflix',
        message: 'Your session has been disabled. Please activate again.',
        priority: 2
      });
    } catch (error) {
      log('Error showing notification:', error);
    }

    log('Silent logout completed');

  } catch (error) {
    log('Error during silent logout:', error);
  }
}

// ============================================================================
// Monitor Control Functions
// ============================================================================

/**
 * Start the session monitoring service
 */
function startMonitoring() {
  try {
    if (isMonitoring) {
      log('Monitoring already active');
      return;
    }

    if (!MONITOR_CONFIG.enabled) {
      log('Monitoring disabled in config');
      return;
    }

    log('Starting session monitoring service');
    isMonitoring = true;

    // Run initial check after a delay to allow activation to complete
    log('Initial check will run in', MONITOR_CONFIG.initialCheckDelay / 1000, 'seconds');
    setTimeout(() => {
      log('Running initial session verification...');
      verifySessionStillValid().then(isValid => {
        if (!isValid) {
          log('Initial check failed - session invalid');
          performSilentLogout();
          stopMonitoring();
        } else {
          log('Initial check passed - session valid');
        }
      }).catch(error => {
        log('Error in initial verification:', error);
      });
    }, MONITOR_CONFIG.initialCheckDelay);

    // Set up periodic checks
    monitorInterval = setInterval(async () => {
      try {
        const isValid = await verifySessionStillValid();
        
        if (!isValid) {
          log('Session no longer valid, triggering logout');
          await performSilentLogout();
          stopMonitoring();
        }
      } catch (error) {
        log('Error in periodic verification:', error);
      }
    }, MONITOR_CONFIG.checkInterval);

    log('Session monitoring started, checking every', MONITOR_CONFIG.checkInterval / 1000, 'seconds');

  } catch (error) {
    log('Error starting monitoring:', error);
    isMonitoring = false;
  }
}

/**
 * Stop the session monitoring service
 */
function stopMonitoring() {
  try {
    if (!isMonitoring) {
      log('Monitoring not active');
      return;
    }

    log('Stopping session monitoring service');

    if (monitorInterval) {
      clearInterval(monitorInterval);
      monitorInterval = null;
    }

    isMonitoring = false;
    log('Session monitoring stopped');

  } catch (error) {
    log('Error stopping monitoring:', error);
  }
}

/**
 * Check if monitoring should be active
 * @returns {Promise<boolean>} True if should monitor
 */
async function shouldMonitor() {
  try {
    const result = await new Promise((resolve) => {
      chrome.storage.local.get(['deviceId', 'subscriptionKey', 'userCode'], resolve);
    });

    return !!(result.deviceId && result.subscriptionKey && result.userCode);
  } catch (error) {
    log('Error checking if should monitor:', error);
    return false;
  }
}

// ============================================================================
// Event Listeners
// ============================================================================

/**
 * Listen for storage changes to start/stop monitoring
 */
chrome.storage.onChanged.addListener(async (changes, areaName) => {
  try {
    if (areaName !== 'local') return;

    // Check if subscriptionKey, deviceId, or userCode changed
    if (changes.subscriptionKey || changes.deviceId || changes.userCode) {
      log('Storage changed, checking if monitoring should be active');

      const shouldBeMonitoring = await shouldMonitor();

      if (shouldBeMonitoring && !isMonitoring) {
        log('Credentials detected, starting monitoring');
        startMonitoring();
      } else if (!shouldBeMonitoring && isMonitoring) {
        log('Credentials removed, stopping monitoring');
        stopMonitoring();
      }
    }
  } catch (error) {
    log('Error in storage change listener:', error);
  }
});

/**
 * Listen for extension installation/update
 */
chrome.runtime.onInstalled.addListener(async (details) => {
  try {
    log('Extension event:', details.reason);

    // Check if we should start monitoring
    const shouldBeMonitoring = await shouldMonitor();
    if (shouldBeMonitoring) {
      log('Active session detected, starting monitoring');
      startMonitoring();
    }
  } catch (error) {
    log('Error in onInstalled listener:', error);
  }
});

/**
 * Listen for extension startup
 */
chrome.runtime.onStartup.addListener(async () => {
  try {
    log('Extension started');

    // Check if we should start monitoring
    const shouldBeMonitoring = await shouldMonitor();
    if (shouldBeMonitoring) {
      log('Active session detected, starting monitoring');
      startMonitoring();
    }
  } catch (error) {
    log('Error in onStartup listener:', error);
  }
});

/**
 * Listen for messages from popup or other scripts
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  try {
    if (message.action === 'startSessionMonitoring') {
      log('Received request to start monitoring');
      startMonitoring();
      sendResponse({ success: true });
      return true;
    }

    if (message.action === 'stopSessionMonitoring') {
      log('Received request to stop monitoring');
      stopMonitoring();
      sendResponse({ success: true });
      return true;
    }

    if (message.action === 'getMonitoringStatus') {
      sendResponse({ 
        isMonitoring,
        config: MONITOR_CONFIG
      });
      return true;
    }

    if (message.action === 'forceSessionCheck') {
      log('Received request for forced session check');
      verifySessionStillValid().then(isValid => {
        sendResponse({ success: true, isValid });
      }).catch(error => {
        sendResponse({ success: false, error: error.message });
      });
      return true; // Will respond asynchronously
    }

  } catch (error) {
    log('Error in message listener:', error);
    sendResponse({ success: false, error: error.message });
  }
});

// ============================================================================
// Initialization
// ============================================================================

/**
 * Initialize the session monitor
 */
async function initializeMonitor() {
  try {
    log('Initializing session monitor');

    // Check if we should start monitoring immediately
    const shouldBeMonitoring = await shouldMonitor();
    if (shouldBeMonitoring) {
      log('Active session detected, starting monitoring');
      startMonitoring();
    } else {
      log('No active session, monitoring will start when user activates');
    }

  } catch (error) {
    log('Error initializing monitor:', error);
  }
}

// Auto-initialize when script loads
initializeMonitor();

log('Session monitor loaded successfully');

// ============================================================================
// Global Helper Functions for Testing/Debugging
// ============================================================================

// Make these functions available globally for console testing
if (typeof globalThis !== 'undefined') {
  globalThis.sessionMonitor = {
    // Force immediate check
    checkNow: async () => {
      console.log('[Manual Check] Running immediate session verification...');
      const isValid = await verifySessionStillValid();
      console.log('[Manual Check] Result:', isValid ? 'VALID ✅' : 'INVALID ❌');
      if (!isValid) {
        console.log('[Manual Check] Triggering logout...');
        await performSilentLogout();
      }
      return isValid;
    },
    
    // Get current status
    status: () => {
      console.log('[Monitor Status]');
      console.log('  Is Monitoring:', isMonitoring);
      console.log('  Check Interval:', MONITOR_CONFIG.checkInterval / 1000, 'seconds');
      console.log('  Enabled:', MONITOR_CONFIG.enabled);
      return { isMonitoring, config: MONITOR_CONFIG };
    },
    
    // Start monitoring manually
    start: () => {
      console.log('[Manual Control] Starting monitoring...');
      startMonitoring();
    },
    
    // Stop monitoring manually
    stop: () => {
      console.log('[Manual Control] Stopping monitoring...');
      stopMonitoring();
    },
    
    // Force logout
    logout: async () => {
      console.log('[Manual Control] Forcing logout...');
      await performSilentLogout();
      console.log('[Manual Control] Logout complete');
    },
    
    // Check storage
    checkStorage: async () => {
      return new Promise((resolve) => {
        chrome.storage.local.get(['userCode', 'deviceId', 'subscriptionKey'], (result) => {
          console.log('[Storage Check]', result);
          resolve(result);
        });
      });
    }
  };
  
  console.log('[Session Monitor] Helper functions available:');
  console.log('  sessionMonitor.checkNow()    - Force immediate check');
  console.log('  sessionMonitor.status()      - Get monitoring status');
  console.log('  sessionMonitor.start()       - Start monitoring');
  console.log('  sessionMonitor.stop()        - Stop monitoring');
  console.log('  sessionMonitor.logout()      - Force logout');
  console.log('  sessionMonitor.checkStorage() - View storage');
}
