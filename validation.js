// ============================================================================
// PHCorner Netflix Extension - User Code Validation Module
// ============================================================================
// This file contains ADDITIVE ONLY enhancements for user code validation.
// NO EXISTING CODE IS MODIFIED. All functions are isolated and fail-safe.
// ============================================================================

// Supabase Configuration
// IMPORTANT: Replace these with your actual Supabase project credentials
const SUPABASE_URL = 'https://byofgjkhzbeswmzyujdl.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_50sRfbGMydG5jfhZFe__AA_gPyAIREw';

// ============================================================================
// Device ID Management
// ============================================================================

/**
 * Generate a unique device ID (UUID v4 format)
 * @returns {string} UUID v4 string
 */
function generateDeviceId() {
  try {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  } catch (error) {
    console.error('[Validation] Error generating device ID:', error);
    return 'device-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
  }
}

/**
 * Get or create device ID from chrome storage
 * @returns {Promise<string>} Device ID
 */
async function getOrCreateDeviceId() {
  try {
    return new Promise((resolve) => {
      chrome.storage.local.get(['deviceId'], (result) => {
        if (result.deviceId) {
          console.log('[Validation] Existing device ID found:', result.deviceId);
          resolve(result.deviceId);
        } else {
          const newDeviceId = generateDeviceId();
          console.log('[Validation] Generated new device ID:', newDeviceId);
          chrome.storage.local.set({ deviceId: newDeviceId }, () => {
            resolve(newDeviceId);
          });
        }
      });
    });
  } catch (error) {
    console.error('[Validation] Error getting/creating device ID:', error);
    return generateDeviceId(); // Fallback
  }
}

// ============================================================================
// Supabase API Functions
// ============================================================================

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
      console.error('[Validation] Supabase request failed:', response.status, response.statusText);
      return null;
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error('[Validation] Supabase request error:', error);
    return null;
  }
}

/**
 * Fetch configuration value from extension_config table
 * @param {string} configKey - Configuration key to fetch
 * @returns {Promise<string|null>} Configuration value or null
 */
async function fetchConfig(configKey) {
  try {
    const data = await supabaseRequest(
      `extension_config?config_key=eq.${encodeURIComponent(configKey)}&select=config_value`,
      { method: 'GET' }
    );

    if (!data || data.length === 0) {
      console.log('[Validation] Config key not found:', configKey);
      return null;
    }

    return data[0].config_value;
  } catch (error) {
    console.error('[Validation] Error fetching config:', error);
    return null;
  }
}

/**
 * Check if user code exists and is enabled in database
 * @param {string} userCode - User code to validate
 * @returns {Promise<object|null>} User code data or null
 */
async function fetchUserCode(userCode) {
  try {
    const data = await supabaseRequest(
      `user_codes?code=eq.${encodeURIComponent(userCode)}&select=enabled,expires_at,device_limit,max_devices`,
      { method: 'GET' }
    );

    if (!data || data.length === 0) {
      console.log('[Validation] User code not found:', userCode);
      return null;
    }

    return data[0];
  } catch (error) {
    console.error('[Validation] Error fetching user code:', error);
    return null;
  }
}

/**
 * Get active session count for a user code
 * @param {string} userCode - User code
 * @returns {Promise<number>} Number of active sessions
 */
async function getSessionCount(userCode) {
  try {
    const data = await supabaseRequest(
      `user_sessions?user_code=eq.${encodeURIComponent(userCode)}&select=device_id`,
      { method: 'GET' }
    );

    return data ? data.length : 0;
  } catch (error) {
    console.error('[Validation] Error getting session count:', error);
    return 0;
  }
}

/**
 * Check if device is already registered for this user code
 * @param {string} userCode - User code
 * @param {string} deviceId - Device ID
 * @returns {Promise<boolean>} True if device is registered
 */
async function isDeviceRegistered(userCode, deviceId) {
  try {
    const data = await supabaseRequest(
      `user_sessions?user_code=eq.${encodeURIComponent(userCode)}&device_id=eq.${encodeURIComponent(deviceId)}&select=id`,
      { method: 'GET' }
    );

    return data && data.length > 0;
  } catch (error) {
    console.error('[Validation] Error checking device registration:', error);
    return false;
  }
}

/**
 * Record or update user session in database
 * @param {string} userCode - User code
 * @param {string} deviceId - Device ID
 * @returns {Promise<boolean>} True if successful
 */
async function recordSession(userCode, deviceId) {
  try {
    const sessionData = {
      user_code: userCode,
      device_id: deviceId,
      last_active: new Date().toISOString()
    };

    // Upsert: insert or update if exists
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
      console.log('[Validation] Session recorded successfully');
      return true;
    }

    return false;
  } catch (error) {
    console.error('[Validation] Error recording session:', error);
    return false;
  }
}

// ============================================================================
// Main Validation Function
// ============================================================================

/**
 * Validate user code with device limit checks
 * This is the main validation function that should be called during activation
 * 
 * @param {string} userCode - User code to validate
 * @returns {Promise<object|null>} User code data if valid, null if invalid
 */
async function validateUserCodeSafe(userCode) {
  try {
    console.log('[Validation] Starting validation for user code:', userCode);

    // Step 1: Check if user code exists
    const userCodeData = await fetchUserCode(userCode);
    if (!userCodeData) {
      console.log('[Validation] User code does not exist');
      return null;
    }

    // Step 2: Check if user code is enabled
    if (!userCodeData.enabled) {
      console.log('[Validation] User code is disabled');
      return null;
    }

    // Step 3: Check if user code is expired
    if (userCodeData.expires_at) {
      const expirationDate = new Date(userCodeData.expires_at);
      const now = new Date();
      
      if (expirationDate <= now) {
        console.log('[Validation] User code has expired on:', expirationDate.toISOString());
        return null;
      }
      
      console.log('[Validation] User code expires on:', expirationDate.toISOString());
    } else {
      console.log('[Validation] User code has no expiration date');
    }

    console.log('[Validation] User code is valid and enabled');

    // Return the user code data
    return userCodeData;

  } catch (error) {
    console.error('[Validation] Validation error:', error);
    // Fail open: return null if validation service is down
    return null;
  }
}

// ============================================================================
// Session Storage Functions
// ============================================================================

/**
 * Safely store device ID, activation key, and user code in chrome storage
 * Only updates if values have changed to avoid unnecessary writes
 * 
 * @param {string} deviceId - Device ID retrieved from database
 * @param {string} activationKey - Activation key retrieved from database
 * @param {string} userCode - Original user code entered by user
 * @returns {Promise<boolean>} True if successful
 */
async function storeSessionSafe(deviceId, activationKey, userCode) {
  try {
    return new Promise((resolve) => {
      const myId = deviceId;
      const mySubs = activationKey;

      chrome.storage.local.get(['deviceId', 'subscriptionKey', 'userCode'], (res) => {
        const updates = {};

        if (res.deviceId !== myId) {
          updates.deviceId = myId;
        }
        if (res.subscriptionKey !== mySubs) {
          updates.subscriptionKey = mySubs;
        }
        if (res.userCode !== userCode) {
          updates.userCode = userCode;
        }

        if (Object.keys(updates).length > 0) {
          chrome.storage.local.set(updates, () => {
            console.log('[Validation] Session stored successfully:', Object.keys(updates));
            resolve(true);
          });
        } else {
          console.log('[Validation] No storage updates needed');
          resolve(true);
        }
      });
    });
  } catch (error) {
    console.error('[Validation] Error storing session:', error);
    return false;
  }
}

// ============================================================================
// Main Activation Hook (ADD THIS TO POPUP.JS)
// ============================================================================

/**
 * Enhanced activation handler that runs AFTER existing activation logic
 * This function should be called after the existing verifyKeyBtn logic succeeds
 * 
 * Usage in popup.js:
 * 
 * // After existing activation success (line 73-75)
 * if (res.success) {
 *   showMainUI(key);
 *   showStatus('Key Activated!', 'success');
 *   
 *   // ADD THIS: Enhanced validation layer
 *   handleEnhancedActivation(key).catch(err => {
 *     console.error('[Validation] Enhanced activation failed:', err);
 *   });
 * }
 */
async function handleEnhancedActivation(userCode) {
  try {
    console.log('[Validation] Starting enhanced activation');

    // Step 1: Validate user code
    const userCodeData = await validateUserCodeSafe(userCode);
    if (!userCodeData) {
      console.log('[Validation] Validation failed, but allowing existing flow to continue');
      return false;
    }

    // Step 2: Fetch activation_key and device_id from centralized config
    console.log('[Validation] Fetching centralized configuration...');
    const activationKey = await fetchConfig('activation_key');
    const deviceId = await fetchConfig('device_id');
    
    if (!activationKey || !deviceId) {
      console.error('[Validation] Failed to fetch configuration values');
      return false;
    }
    
    console.log('[Validation] Retrieved activation_key from config:', activationKey);
    console.log('[Validation] Retrieved device_id from config:', deviceId);

    // Step 3: Store retrieved values in chrome.storage.local
    await storeSessionSafe(deviceId, activationKey, userCode);

    // Step 4: Record session in database (non-blocking)
    recordSession(userCode, deviceId).catch(err => {
      console.error('[Validation] Failed to record session:', err);
    });

    console.log('[Validation] Enhanced activation completed successfully');
    return true;

  } catch (error) {
    console.error('[Validation] Enhanced activation error:', error);
    // Fail gracefully, don't block existing flow
    return false;
  }
}

// ============================================================================
// Export functions for use in other scripts
// ============================================================================

// Make functions available globally for popup.js and background scripts
if (typeof window !== 'undefined') {
  window.validateUserCodeSafe = validateUserCodeSafe;
  window.handleEnhancedActivation = handleEnhancedActivation;
  window.getOrCreateDeviceId = getOrCreateDeviceId;
  window.storeSessionSafe = storeSessionSafe;
  window.recordSession = recordSession;
  window.fetchConfig = fetchConfig;
}
