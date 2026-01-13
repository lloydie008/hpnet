// ============================================================================
// PHCorner Netflix Extension - Enhanced Popup Script v3
// ============================================================================
// This file intercepts user code input, validates it, retrieves the real
// activation key from database, then passes it to the original verification
// ============================================================================

(function() {
  'use strict';

  console.log('[Enhanced Popup] Initializing user code validation layer v3');

  // ============================================================================
  // Configuration
  // ============================================================================

  const ENHANCEMENT_CONFIG = {
    enableValidation: true,
    enableLogging: true
  };

  // ============================================================================
  // Utility Functions
  // ============================================================================

  function log(...args) {
    if (ENHANCEMENT_CONFIG.enableLogging) {
      console.log('[Enhanced Popup]', ...args);
    }
  }

  function isValidationModuleLoaded() {
    return typeof window.validateUserCodeSafe === 'function' &&
           typeof window.fetchConfig === 'function';
  }

  // ============================================================================
  // Enhanced Activation Flow
  // ============================================================================

  /**
   * Validate user code and get real activation key from database
   * @param {string} userCode - User code entered by user
   * @returns {Promise<{success: boolean, activationKey?: string, deviceId?: string, error?: string}>}
   */
  async function validateAndGetCredentials(userCode) {
    try {
      log('Validating user code:', userCode);

      // Step 1: Validate user code
      const validationResult = await window.validateUserCodeSafe(userCode);
      
      if (!validationResult || !validationResult.enabled) {
        log('User code validation failed');
        return {
          success: false,
          error: 'Invalid, disabled, or expired user code'
        };
      }

      log('User code is valid');

      // Step 2: Fetch activation_key and device_id from config
      log('Fetching activation credentials from database...');
      
      const activationKey = await window.fetchConfig('activation_key');
      const deviceId = await window.fetchConfig('device_id');

      if (!activationKey) {
        log('Failed to fetch activation_key from config');
        return {
          success: false,
          error: 'Failed to retrieve activation key from database'
        };
      }

      log('Successfully retrieved credentials');
      log('Activation Key:', activationKey);
      log('Device ID:', deviceId);

      // Step 3: Store user code for session monitoring
      await new Promise((resolve) => {
        chrome.storage.local.set({ userCode: userCode }, resolve);
      });

      // Step 4: Record session (non-blocking)
      if (window.recordSession && deviceId) {
        window.recordSession(userCode, deviceId).catch(err => {
          log('Failed to record session:', err);
        });
      }

      return {
        success: true,
        activationKey: activationKey,
        deviceId: deviceId
      };

    } catch (error) {
      console.error('[Enhanced Popup] Error in validateAndGetCredentials:', error);
      return {
        success: false,
        error: 'Validation error: ' + error.message
      };
    }
  }

  // ============================================================================
  // Button Interception
  // ============================================================================

  /**
   * Intercept the activation button to validate user code first,
   * then pass the real activation key to the original function
   */
  function interceptActivationButton() {
    try {
      const verifyKeyBtn = document.getElementById('verifyKeyBtn');
      const subscriptionKeyInput = document.getElementById('subscriptionKey');

      if (!verifyKeyBtn || !subscriptionKeyInput) {
        console.error('[Enhanced Popup] Required elements not found');
        return;
      }

      log('Intercepting activation button');

      // Clone button to remove all existing event listeners
      const newButton = verifyKeyBtn.cloneNode(true);
      verifyKeyBtn.parentNode.replaceChild(newButton, verifyKeyBtn);

      // Add our new handler
      newButton.addEventListener('click', async function(event) {
        try {
          const userCode = subscriptionKeyInput.value.trim();

          if (!userCode) {
            log('No user code entered');
            showError('Please enter a user code');
            return;
          }

          log('='.repeat(60));
          log('USER CODE ENTERED:', userCode);
          log('='.repeat(60));

          // Disable button and show loading
          newButton.disabled = true;
          newButton.textContent = 'Validating...';

          // Validate user code and get real credentials
          if (ENHANCEMENT_CONFIG.enableValidation && isValidationModuleLoaded()) {
            log('Running validation...');
            
            const result = await validateAndGetCredentials(userCode);

            if (!result.success) {
              log('❌ Validation failed:', result.error);
              newButton.disabled = false;
              newButton.textContent = 'Activate';
              showError(result.error || 'Invalid user code');
              return;
            }

            log('✅ Validation passed');
            log('Using activation key:', result.activationKey);
            log('Using device ID:', result.deviceId);

            // IMPORTANT: Store device_id BEFORE calling verify
            // The original function checks if activation_key matches the stored device_id
            log('Storing device_id before verification...');
            
            await new Promise((resolve) => {
              chrome.storage.local.set({ deviceId: result.deviceId }, () => {
                log('Device ID stored successfully');
                resolve();
              });
            });

            // Now call the original verification with the REAL activation key
            newButton.textContent = 'Activating...';
            
            chrome.runtime.sendMessage(
              { action: 'verifyKey', key: result.activationKey },
              (response) => {
                newButton.disabled = false;
                newButton.textContent = 'Activate';

                if (response && response.success) {
                  log('✅ Activation successful');
                  
                  // Show main UI
                  const authSection = document.getElementById('authSection');
                  const mainSection = document.getElementById('mainSection');
                  
                  if (authSection) authSection.style.display = 'none';
                  if (mainSection) mainSection.style.display = 'block';
                  
                  showSuccess('Activated successfully!');
                  
                  log('='.repeat(60));
                  log('ACTIVATION COMPLETE');
                  log('='.repeat(60));
                } else {
                  log('❌ Activation failed:', response?.error);
                  showError(response?.error || 'Activation failed');
                }
              }
            );

          } else {
            // Validation disabled or module not loaded
            log('Validation disabled, using user code as-is');
            
            chrome.runtime.sendMessage(
              { action: 'verifyKey', key: userCode },
              (response) => {
                newButton.disabled = false;
                newButton.textContent = 'Activate';

                if (response && response.success) {
                  const authSection = document.getElementById('authSection');
                  const mainSection = document.getElementById('mainSection');
                  
                  if (authSection) authSection.style.display = 'none';
                  if (mainSection) mainSection.style.display = 'block';
                  
                  showSuccess('Activated successfully!');
                } else {
                  showError(response?.error || 'Activation failed');
                }
              }
            );
          }

        } catch (error) {
          console.error('[Enhanced Popup] Error in activation handler:', error);
          newButton.disabled = false;
          newButton.textContent = 'Activate';
          showError('An error occurred');
        }
      });

      log('✅ Activation button intercepted successfully');

    } catch (error) {
      console.error('[Enhanced Popup] Error intercepting activation button:', error);
    }
  }

  // ============================================================================
  // UI Helper Functions
  // ============================================================================

  function showError(message) {
    const footerText = document.getElementById('footerText');
    if (footerText) {
      footerText.textContent = message;
      footerText.style.color = '#ef4444';
      setTimeout(() => {
        footerText.textContent = 'Ready';
        footerText.style.color = '#64748b';
      }, 3000);
    }
  }

  function showSuccess(message) {
    const footerText = document.getElementById('footerText');
    if (footerText) {
      footerText.textContent = message;
      footerText.style.color = '#10b981';
      setTimeout(() => {
        footerText.textContent = 'Ready';
        footerText.style.color = '#64748b';
      }, 3000);
    }
  }

  // ============================================================================
  // Initialization
  // ============================================================================

  function initializeEnhancements() {
    try {
      log('Initializing enhancements v3');

      // Check if validation module is available
      if (!isValidationModuleLoaded()) {
        console.warn('[Enhanced Popup] Validation module not loaded');
        console.warn('[Enhanced Popup] Make sure validation.js is loaded before popup-enhanced.js');
      } else {
        log('✅ Validation module loaded');
      }

      // Intercept activation button
      interceptActivationButton();

      log('✅ All enhancements initialized');

    } catch (error) {
      console.error('[Enhanced Popup] Error during initialization:', error);
    }
  }

  // ============================================================================
  // Auto-Initialize
  // ============================================================================

  // Wait for DOM to be ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeEnhancements);
  } else {
    // DOM is already ready, but wait a bit for other scripts to load
    setTimeout(initializeEnhancements, 100);
  }

})();
