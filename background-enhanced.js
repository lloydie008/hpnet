// ============================================================================
// PHCorner Netflix Extension - Enhanced Background Script
// ============================================================================
// This file contains ADDITIVE ONLY enhancements to background functionality.
// NO EXISTING CODE IS MODIFIED. Runs alongside background.min.js
// ============================================================================

console.log('[Background Enhanced] Loading enhanced background script');

// ============================================================================
// Import Session Monitor
// ============================================================================

// The session monitor will be loaded via manifest.json as a separate script
// This file provides integration points and additional background functionality

// ============================================================================
// Configuration
// ============================================================================

const BACKGROUND_ENHANCEMENT_CONFIG = {
  enableSessionMonitoring: true,
  enableAutoSync: true,
  enableLogging: true
};

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Safe logger
 */
function log(...args) {
  if (BACKGROUND_ENHANCEMENT_CONFIG.enableLogging) {
    console.log('[Background Enhanced]', ...args);
  }
}

// ============================================================================
// Storage Sync Functions
// ============================================================================

/**
 * Sync session data periodically
 * This ensures the session is kept alive and tracked properly
 */
async function syncSessionData() {
  try {
    log('Syncing session data');

    const result = await new Promise((resolve) => {
      chrome.storage.local.get(['deviceId', 'subscriptionKey'], resolve);
    });

    if (!result.deviceId || !result.subscriptionKey) {
      log('No active session to sync');
      return;
    }

    // Trigger a session check via message to session monitor
    chrome.runtime.sendMessage({ action: 'forceSessionCheck' }, (response) => {
      if (response && response.success) {
        log('Session sync completed, valid:', response.isValid);
      } else {
        log('Session sync failed');
      }
    });

  } catch (error) {
    log('Error syncing session data:', error);
  }
}

// ============================================================================
// Enhanced Message Handlers
// ============================================================================

/**
 * Add enhanced message handlers that work alongside existing handlers
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  try {
    // Handle enhanced activation completion
    if (message.action === 'enhancedActivationComplete') {
      log('Enhanced activation completed');
      
      // Start session monitoring
      if (BACKGROUND_ENHANCEMENT_CONFIG.enableSessionMonitoring) {
        chrome.runtime.sendMessage({ action: 'startSessionMonitoring' });
      }
      
      sendResponse({ success: true });
      return true;
    }

    // Handle session status request
    if (message.action === 'getEnhancedStatus') {
      chrome.runtime.sendMessage({ action: 'getMonitoringStatus' }, (response) => {
        sendResponse({
          success: true,
          monitoring: response
        });
      });
      return true; // Will respond asynchronously
    }

    // Handle manual session sync request
    if (message.action === 'syncSession') {
      syncSessionData().then(() => {
        sendResponse({ success: true });
      }).catch(error => {
        sendResponse({ success: false, error: error.message });
      });
      return true; // Will respond asynchronously
    }

  } catch (error) {
    log('Error in enhanced message handler:', error);
    // Don't send response, let other handlers process the message
  }
});

// ============================================================================
// Periodic Sync
// ============================================================================

/**
 * Set up periodic session sync
 */
function setupPeriodicSync() {
  try {
    if (!BACKGROUND_ENHANCEMENT_CONFIG.enableAutoSync) {
      log('Auto sync disabled');
      return;
    }

    log('Setting up periodic session sync');

    // Sync every 10 minutes
    setInterval(() => {
      syncSessionData();
    }, 10 * 60 * 1000);

  } catch (error) {
    log('Error setting up periodic sync:', error);
  }
}

// ============================================================================
// Tab Management
// ============================================================================

/**
 * Monitor tab updates to ensure session is valid when user visits Netflix
 */
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  try {
    if (changeInfo.status === 'loading' && tab.url && tab.url.includes('netflix.com')) {
      log('Netflix tab detected, checking session validity');
      
      // Trigger a quick session check
      chrome.runtime.sendMessage({ action: 'forceSessionCheck' }, (response) => {
        if (response && !response.isValid) {
          log('Session invalid, user may need to reactivate');
        }
      });
    }
  } catch (error) {
    log('Error in tab update listener:', error);
  }
});

// ============================================================================
// Alarm-based Session Checks
// ============================================================================

/**
 * Set up Chrome alarms for reliable periodic checks
 * This is more reliable than setInterval for service workers
 */
function setupAlarms() {
  try {
    log('Setting up session check alarms');

    // Create an alarm that fires every 5 minutes
    chrome.alarms.create('sessionCheck', {
      periodInMinutes: 5
    });

    // Listen for alarm
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === 'sessionCheck') {
        log('Session check alarm triggered');
        syncSessionData();
      }
    });

  } catch (error) {
    log('Error setting up alarms:', error);
  }
}

// ============================================================================
// Initialization
// ============================================================================

/**
 * Initialize enhanced background functionality
 */
async function initializeEnhancedBackground() {
  try {
    log('Initializing enhanced background functionality');

    // Set up periodic sync
    setupPeriodicSync();

    // Set up alarms for reliable checks
    setupAlarms();

    // Check if there's an active session
    const result = await new Promise((resolve) => {
      chrome.storage.local.get(['deviceId', 'subscriptionKey'], resolve);
    });

    if (result.deviceId && result.subscriptionKey) {
      log('Active session detected');
      
      // Ensure monitoring is started
      if (BACKGROUND_ENHANCEMENT_CONFIG.enableSessionMonitoring) {
        setTimeout(() => {
          chrome.runtime.sendMessage({ action: 'startSessionMonitoring' });
        }, 1000);
      }
    }

    log('Enhanced background functionality initialized');

  } catch (error) {
    log('Error initializing enhanced background:', error);
  }
}

// ============================================================================
// Auto-Initialize
// ============================================================================

// Initialize when script loads
initializeEnhancedBackground();

log('Enhanced background script loaded successfully');
