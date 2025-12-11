// LoomKiller Content Script Entry Point
// Creates Shadow DOM and mounts React app

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { MESSAGE_TYPES, isExtensionMessage } from '../lib/messages';

console.log('[LoomKiller] Content script starting...');

const SHADOW_HOST_ID = 'loom-killer-root';

// State
let isVisible = false;
let root: ReactDOM.Root | null = null;
let shadowRoot: ShadowRoot | null = null;

// Create the Shadow DOM container
function createShadowHost(): ShadowRoot {
  console.log('[LoomKiller] Creating shadow host...');
  
  // Check if already exists
  let host = document.getElementById(SHADOW_HOST_ID);
  
  if (!host) {
    host = document.createElement('div');
    host.id = SHADOW_HOST_ID;
    host.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 0;
      height: 0;
      z-index: 2147483647;
      pointer-events: none;
    `;
    document.body.appendChild(host);
    console.log('[LoomKiller] Shadow host element created');
  }

  // Create shadow root if not exists
  if (!host.shadowRoot) {
    const shadow = host.attachShadow({ mode: 'open' });
    
    // Inject styles into shadow DOM
    const styleSheet = document.createElement('style');
    styleSheet.textContent = getStyles();
    shadow.appendChild(styleSheet);
    
    // Create app container
    const appContainer = document.createElement('div');
    appContainer.id = 'loom-killer-app';
    appContainer.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      pointer-events: none;
    `;
    shadow.appendChild(appContainer);
    
    console.log('[LoomKiller] Shadow DOM created');
    return shadow;
  }
  
  return host.shadowRoot;
}

// Mount React app
function mountApp() {
  console.log('[LoomKiller] Mounting app, isVisible:', isVisible);
  
  if (!shadowRoot) {
    shadowRoot = createShadowHost();
  }
  
  const appContainer = shadowRoot.getElementById('loom-killer-app');
  if (!appContainer) {
    console.error('[LoomKiller] App container not found');
    return;
  }
  
  if (!root) {
    root = ReactDOM.createRoot(appContainer);
    console.log('[LoomKiller] React root created');
  }
  
  root.render(
    React.createElement(App, { 
      visible: isVisible,
      onVisibilityChange: (visible: boolean) => {
        console.log('[LoomKiller] Visibility changed to:', visible);
        isVisible = visible;
      }
    })
  );
}

// Toggle visibility
function toggleVisibility() {
  isVisible = !isVisible;
  console.log('[LoomKiller] Toggling visibility to:', isVisible);
  mountApp();
  
  // Notify background of visibility change
  chrome.runtime.sendMessage({
    type: MESSAGE_TYPES.CONTROL_HUB_VISIBLE,
    visible: isVisible,
  }).catch(err => console.error('[LoomKiller] Error sending message:', err));
}

// Listen for messages from background
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  console.log('[LoomKiller Content] Received message:', message);
  
  if (!isExtensionMessage(message)) {
    console.log('[LoomKiller Content] Not a valid extension message');
    return false;
  }
  
  switch (message.type) {
    case MESSAGE_TYPES.TOGGLE_CONTROL_HUB:
      console.log('[LoomKiller Content] Processing TOGGLE_CONTROL_HUB');
      console.log('[LoomKiller Content] Current visibility:', isVisible, '-> will toggle to:', !isVisible);
      toggleVisibility();
      sendResponse({ success: true, visible: isVisible });
      break;
    default:
      console.log('[LoomKiller Content] Unknown message type:', message.type);
  }
  
  return true;
});

// Initialize when DOM is ready
function init() {
  console.log('[LoomKiller] Init called, document.body:', !!document.body);
  
  if (document.body) {
    mountApp();
    console.log('[LoomKiller] Content script fully initialized!');
  } else {
    console.log('[LoomKiller] Waiting for document.body...');
    document.addEventListener('DOMContentLoaded', () => {
      mountApp();
      console.log('[LoomKiller] Content script initialized after DOMContentLoaded');
    });
  }
}

// Start initialization
init();

// Inline styles for Shadow DOM isolation
function getStyles(): string {
  return `
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

    #loom-killer-app {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      color: #ffffff;
    }

    /* Control Hub Container */
    .lk-control-hub {
      position: fixed;
      top: 20px;
      right: 20px;
      width: 380px;
      background: linear-gradient(135deg, rgba(30, 30, 40, 0.95) 0%, rgba(20, 20, 30, 0.98) 100%);
      backdrop-filter: blur(20px);
      border-radius: 20px;
      border: 1px solid rgba(255, 255, 255, 0.1);
      box-shadow: 
        0 25px 50px -12px rgba(0, 0, 0, 0.5),
        0 0 0 1px rgba(255, 255, 255, 0.05) inset;
      pointer-events: auto;
      overflow: hidden;
      animation: slideIn 0.3s ease-out;
    }

    @keyframes slideIn {
      from {
        opacity: 0;
        transform: translateY(-20px) scale(0.95);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes slideOut {
      from {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      to {
        opacity: 0;
        transform: translateY(-20px) scale(0.95);
      }
    }

    .lk-control-hub.closing {
      animation: slideOut 0.2s ease-in forwards;
    }

    /* Header */
    .lk-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 20px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }

    .lk-logo {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .lk-logo-icon {
      width: 32px;
      height: 32px;
      background: linear-gradient(135deg, #ff6b6b 0%, #ff8e53 100%);
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .lk-logo-text {
      font-size: 18px;
      font-weight: 700;
      background: linear-gradient(135deg, #fff 0%, #ccc 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }

    .lk-close-btn {
      width: 28px;
      height: 28px;
      border: none;
      background: rgba(255, 255, 255, 0.1);
      border-radius: 6px;
      color: #888;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.2s;
    }

    .lk-close-btn:hover {
      background: rgba(255, 100, 100, 0.2);
      color: #ff6b6b;
    }

    /* Preview */
    .lk-preview {
      padding: 20px;
      display: flex;
      justify-content: center;
    }

    .lk-preview-container {
      width: 120px;
      height: 120px;
      border-radius: 50%;
      overflow: hidden;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      position: relative;
      box-shadow: 0 8px 32px rgba(102, 126, 234, 0.3);
    }

    .lk-preview-video {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transform: scaleX(-1);
    }

    .lk-preview-placeholder {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: rgba(255, 255, 255, 0.5);
    }

    /* Settings */
    .lk-settings {
      padding: 0 20px 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .lk-setting-row {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .lk-setting-label {
      font-size: 12px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.6);
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .lk-select {
      width: 100%;
      padding: 12px 16px;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 10px;
      color: #fff;
      font-size: 14px;
      cursor: pointer;
      transition: all 0.2s;
      appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23888' d='M6 8L1 3h10z'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 12px center;
    }

    .lk-select:hover {
      border-color: rgba(255, 255, 255, 0.2);
    }

    .lk-select:focus {
      outline: none;
      border-color: #667eea;
      box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.2);
    }

    .lk-select option {
      background: #1a1a2e;
      color: #fff;
    }

    /* Gradient Selector */
    .lk-gradient-options {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }

    .lk-gradient-btn {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      border: 2px solid transparent;
      cursor: pointer;
      transition: all 0.2s;
    }

    .lk-gradient-btn:hover {
      transform: scale(1.1);
    }

    .lk-gradient-btn.active {
      border-color: #fff;
      box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.3);
    }

    .lk-gradient-none { background: #333; }
    .lk-gradient-blur { background: rgba(255, 255, 255, 0.1); backdrop-filter: blur(10px); }
    .lk-gradient-purple { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); }
    .lk-gradient-blue { background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%); }
    .lk-gradient-green { background: linear-gradient(135deg, #11998e 0%, #38ef7d 100%); }
    .lk-gradient-sunset { background: linear-gradient(135deg, #ff6b6b 0%, #feca57 100%); }

    /* Blur Slider */
    .lk-slider {
      width: 100%;
      height: 6px;
      border-radius: 3px;
      background: rgba(255, 255, 255, 0.1);
      appearance: none;
      cursor: pointer;
    }

    .lk-slider::-webkit-slider-thumb {
      appearance: none;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      cursor: pointer;
      box-shadow: 0 2px 8px rgba(102, 126, 234, 0.4);
    }

    /* Actions */
    .lk-actions {
      padding: 20px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
    }

    .lk-start-btn {
      width: 100%;
      padding: 16px;
      border: none;
      border-radius: 12px;
      background: linear-gradient(135deg, #ff6b6b 0%, #ff8e53 100%);
      color: #fff;
      font-size: 16px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.2s;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
    }

    .lk-start-btn:hover {
      transform: translateY(-2px);
      box-shadow: 0 8px 25px rgba(255, 107, 107, 0.4);
    }

    .lk-start-btn:active {
      transform: translateY(0);
    }

    /* Bubble */
    .lk-bubble {
      position: fixed;
      bottom: 20px;
      right: 20px;
      width: 140px;
      height: 140px;
      border-radius: 50%;
      overflow: hidden;
      cursor: grab;
      pointer-events: auto;
      box-shadow: 
        0 10px 40px rgba(0, 0, 0, 0.4),
        0 0 0 3px rgba(255, 255, 255, 0.1);
      transition: box-shadow 0.3s;
      animation: bubbleIn 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
    }

    @keyframes bubbleIn {
      from {
        opacity: 0;
        transform: scale(0.3);
      }
      to {
        opacity: 1;
        transform: scale(1);
      }
    }

    .lk-bubble:active {
      cursor: grabbing;
    }

    .lk-bubble.recording {
      box-shadow: 
        0 10px 40px rgba(255, 107, 107, 0.4),
        0 0 0 3px rgba(255, 107, 107, 0.5);
    }

    .lk-bubble-video {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transform: scaleX(-1);
    }

    .lk-bubble-controls {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.6);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      opacity: 0;
      transition: opacity 0.2s;
    }

    .lk-bubble:hover .lk-bubble-controls {
      opacity: 1;
    }

    .lk-bubble-btn {
      width: 36px;
      height: 36px;
      border: none;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.2);
      color: #fff;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.2s;
    }

    .lk-bubble-btn:hover {
      background: rgba(255, 255, 255, 0.3);
      transform: scale(1.1);
    }

    .lk-bubble-btn.stop {
      background: rgba(255, 107, 107, 0.8);
    }

    .lk-bubble-timer {
      position: absolute;
      bottom: -30px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(0, 0, 0, 0.7);
      padding: 4px 12px;
      border-radius: 12px;
      font-size: 12px;
      font-weight: 600;
      color: #fff;
      white-space: nowrap;
    }

    .lk-bubble-timer.recording::before {
      content: '';
      display: inline-block;
      width: 8px;
      height: 8px;
      background: #ff6b6b;
      border-radius: 50%;
      margin-right: 6px;
      animation: pulse 1s infinite;
    }

    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.5; }
    }

    /* Hidden */
    .lk-hidden {
      display: none !important;
    }
  `;
}
