// LoomKiller Audio Processing (Offscreen Document)
// Handles mic + system audio merging with noise suppression

import { MESSAGE_TYPES, isExtensionMessage } from '../lib/messages';

let audioContext: AudioContext | null = null;
let micStream: MediaStream | null = null;
let systemAudioStream: MediaStream | null = null;
let mergedStream: MediaStream | null = null;

// Initialize audio context
async function initAudioContext() {
    if (!audioContext) {
        audioContext = new AudioContext();
        console.log('[LoomKiller Audio] AudioContext initialized');
    }
    return audioContext;
}

// Apply noise suppression to mic audio
async function processAudioStream(stream: MediaStream): Promise<MediaStreamAudioSourceNode> {
    const ctx = await initAudioContext();
    const source = ctx.createMediaStreamSource(stream);

    // Create a gain node for volume control
    const gainNode = ctx.createGain();
    gainNode.gain.value = 1.0;

    // Create a compressor for level normalization
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -24;
    compressor.knee.value = 30;
    compressor.ratio.value = 12;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.25;

    // Connect the chain
    source.connect(gainNode);
    gainNode.connect(compressor);

    return source;
}

// Merge mic and system audio
export async function mergeAudioStreams(
    micDeviceId: string | null,
    _includeSystemAudio: boolean
): Promise<MediaStream | null> {
    try {
        const ctx = await initAudioContext();
        const destination = ctx.createMediaStreamDestination();

        // Get mic audio
        if (micDeviceId) {
            micStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    deviceId: micDeviceId,
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                },
            });

            const micSource = await processAudioStream(micStream);
            micSource.connect(destination);
        }

        // Note: System audio would come from getDisplayMedia in the content script
        // and be passed here via message. For now, this is a placeholder.

        mergedStream = destination.stream;
        return mergedStream;
    } catch (error) {
        console.error('[LoomKiller Audio] Error merging streams:', error);
        return null;
    }
}

// Cleanup
export function stopAudio() {
    if (micStream) {
        micStream.getTracks().forEach(track => track.stop());
        micStream = null;
    }
    if (systemAudioStream) {
        systemAudioStream.getTracks().forEach(track => track.stop());
        systemAudioStream = null;
    }
    if (audioContext) {
        audioContext.close();
        audioContext = null;
    }
}

// Listen for messages from background/content
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!isExtensionMessage(message)) return;

    console.log('[LoomKiller Audio] Received message:', message.type);

    switch (message.type) {
        case MESSAGE_TYPES.STOP_RECORDING:
        case MESSAGE_TYPES.CANCEL_RECORDING:
            stopAudio();
            sendResponse({ success: true });
            break;
    }

    return true;
});

console.log('[LoomKiller] Audio offscreen document initialized');
