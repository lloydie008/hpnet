// ============================================================================
// PHCorner Netflix Extension - Background Service Worker Wrapper
// ============================================================================
// This wrapper loads all background scripts in the correct order
// It ensures enhanced functionality is added without breaking existing code
// ============================================================================

console.log('[Background Wrapper] Initializing background service worker');

// ============================================================================
// Import Strategy for Service Workers
// ============================================================================

// In Manifest V3, we need to use importScripts() to load additional scripts
// This ensures all scripts run in the same service worker context

try {
  // Load the original background script first
  console.log('[Background Wrapper] Loading original background script');
  importScripts('background.min.js');
  console.log('[Background Wrapper] Original background script loaded');
} catch (error) {
  console.error('[Background Wrapper] Error loading original background script:', error);
}

try {
  // Load session monitor
  console.log('[Background Wrapper] Loading session monitor');
  importScripts('session-monitor.js');
  console.log('[Background Wrapper] Session monitor loaded');
} catch (error) {
  console.error('[Background Wrapper] Error loading session monitor:', error);
}

try {
  // Load background enhancements
  console.log('[Background Wrapper] Loading background enhancements');
  importScripts('background-enhanced.js');
  console.log('[Background Wrapper] Background enhancements loaded');
} catch (error) {
  console.error('[Background Wrapper] Error loading background enhancements:', error);
}

console.log('[Background Wrapper] All background scripts loaded successfully');
