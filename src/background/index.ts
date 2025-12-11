// LoomKiller Background Service Worker
// Handles extension icon clicks and robust script injection

import { MESSAGE_TYPES, type ExtensionMessage } from '../lib/messages';

// Listen for extension icon click
chrome.action.onClicked.addListener(async (tab) => {
    console.log('[LoomKiller Background] Icon clicked for tab:', tab.id, tab.url);

    if (!tab.id) return;

    // Update badge to show activity
    chrome.action.setBadgeText({ text: '...', tabId: tab.id });
    chrome.action.setBadgeBackgroundColor({ color: '#667eea', tabId: tab.id });

    // Validate URL
    if (!tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('edge://') || tab.url.startsWith('about:') || tab.url.startsWith('chrome-extension://')) {
        console.warn('[LoomKiller] Cannot work on browser pages:', tab.url);
        chrome.action.setBadgeText({ text: 'X', tabId: tab.id });
        chrome.action.setBadgeBackgroundColor({ color: '#ff6b6b', tabId: tab.id });
        setTimeout(() => chrome.action.setBadgeText({ text: '', tabId: tab.id }), 2000);
        return;
    }

    try {
        // 1. Try sending message first
        try {
            console.log('[LoomKiller Background] Attempting to contact content script...');
            await chrome.tabs.sendMessage(tab.id, { type: MESSAGE_TYPES.TOGGLE_CONTROL_HUB });
            console.log('[LoomKiller Background] Success!');
            showSuccessBadge(tab.id);
        } catch (error) {
            console.log('[LoomKiller Background] Content script not ready, injecting...');
            // 2. If it fails, inject the script
            await injectContentScript(tab.id);

            // 3. Retry message
            console.log('[LoomKiller Background] Retrying toggle...');
            await new Promise(resolve => setTimeout(resolve, 500)); // Wait for init
            await chrome.tabs.sendMessage(tab.id, { type: MESSAGE_TYPES.TOGGLE_CONTROL_HUB });
            showSuccessBadge(tab.id);
        }
    } catch (error) {
        console.error('[LoomKiller Background] Final error:', error);
        chrome.action.setBadgeText({ text: '!', tabId: tab.id });
        chrome.action.setBadgeBackgroundColor({ color: '#ff6b6b', tabId: tab.id });
    }
});

async function injectContentScript(tabId: number) {
    try {
        // Get the generated loader file from manifest
        const manifest = chrome.runtime.getManifest();
        const contentScript = manifest.content_scripts?.[0]?.js?.[0];
        const cssFile = manifest.content_scripts?.[0]?.css?.[0];

        if (!contentScript) {
            throw new Error('Could not find content script in manifest');
        }

        console.log('[LoomKiller Background] Injecting loader:', contentScript);

        // Inject CSS first if available
        if (cssFile) {
            await chrome.scripting.insertCSS({
                target: { tabId },
                files: [cssFile]
            }).catch(console.warn);
        }

        // Inject the Loader Script (which imports the actual module)
        await chrome.scripting.executeScript({
            target: { tabId },
            files: [contentScript]
        });

    } catch (e) {
        console.error('[LoomKiller Background] Injection failed:', e);
        throw e;
    }
}

function showSuccessBadge(tabId: number) {
    chrome.action.setBadgeText({ text: '✓', tabId });
    chrome.action.setBadgeBackgroundColor({ color: '#38ef7d', tabId });
    setTimeout(() => chrome.action.setBadgeText({ text: '', tabId }), 1000);
}

// Listen for messages from content script
chrome.runtime.onMessage.addListener((_message: ExtensionMessage, _sender, _sendResponse) => {
    // console.log('[LoomKiller Background] Received message:', message.type);
    return true;
});

// Create offscreen document for audio processing
let offscreenDocumentCreated = false;

export async function createOffscreenDocument(): Promise<void> {
    if (offscreenDocumentCreated) return;
    try {
        await chrome.offscreen.createDocument({
            url: 'src/offscreen/index.html',
            reasons: [chrome.offscreen.Reason.USER_MEDIA],
            justification: 'Audio processing for screen recording',
        });
        offscreenDocumentCreated = true;
    } catch (error) {
        if ((error as Error).message?.includes('already exists')) {
            offscreenDocumentCreated = true;
        } else {
            console.warn('[LoomKiller] Offscreen error:', error);
        }
    }
}

console.log('[LoomKiller] Background service worker initialized');
