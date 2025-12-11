// Typed Message Bus for LoomKiller
// Background <-> Content <-> Worker communication

export const MESSAGE_TYPES = {
    // Control Hub
    TOGGLE_CONTROL_HUB: 'TOGGLE_CONTROL_HUB',
    CONTROL_HUB_VISIBLE: 'CONTROL_HUB_VISIBLE',

    // Recording
    START_RECORDING: 'START_RECORDING',
    STOP_RECORDING: 'STOP_RECORDING',
    PAUSE_RECORDING: 'PAUSE_RECORDING',
    RESUME_RECORDING: 'RESUME_RECORDING',
    CANCEL_RECORDING: 'CANCEL_RECORDING',
    RESTART_RECORDING: 'RESTART_RECORDING',

    // Status
    RECORDING_STATUS: 'RECORDING_STATUS',
    RECORDING_ERROR: 'RECORDING_ERROR',
    RECORDING_COMPLETE: 'RECORDING_COMPLETE',

    // Worker
    WORKER_READY: 'WORKER_READY',
    FRAME_PROCESSED: 'FRAME_PROCESSED',
} as const;

export type MessageType = typeof MESSAGE_TYPES[keyof typeof MESSAGE_TYPES];

// Message payloads
export interface ToggleControlHubMessage {
    type: typeof MESSAGE_TYPES.TOGGLE_CONTROL_HUB;
}

export interface ControlHubVisibleMessage {
    type: typeof MESSAGE_TYPES.CONTROL_HUB_VISIBLE;
    visible: boolean;
}

export interface StartRecordingMessage {
    type: typeof MESSAGE_TYPES.START_RECORDING;
    config: RecordingConfig;
}

export interface StopRecordingMessage {
    type: typeof MESSAGE_TYPES.STOP_RECORDING;
}

export interface PauseRecordingMessage {
    type: typeof MESSAGE_TYPES.PAUSE_RECORDING;
}

export interface ResumeRecordingMessage {
    type: typeof MESSAGE_TYPES.RESUME_RECORDING;
}

export interface CancelRecordingMessage {
    type: typeof MESSAGE_TYPES.CANCEL_RECORDING;
}

export interface RestartRecordingMessage {
    type: typeof MESSAGE_TYPES.RESTART_RECORDING;
}

export interface RecordingStatusMessage {
    type: typeof MESSAGE_TYPES.RECORDING_STATUS;
    status: 'idle' | 'recording' | 'paused' | 'processing';
    duration?: number;
}

export interface RecordingErrorMessage {
    type: typeof MESSAGE_TYPES.RECORDING_ERROR;
    error: string;
}

export interface RecordingCompleteMessage {
    type: typeof MESSAGE_TYPES.RECORDING_COMPLETE;
    blobUrl: string;
    duration: number;
}

// Recording configuration
export interface RecordingConfig {
    cameraDeviceId: string | null;
    micDeviceId: string | null;
    includeSystemAudio: boolean;
    gradientType: GradientType;
    blurIntensity: number;
}

export type GradientType =
    | 'none'
    | 'blur'
    | 'gradient-purple'
    | 'gradient-blue'
    | 'gradient-green'
    | 'gradient-sunset';

// Union type of all messages
export type ExtensionMessage =
    | ToggleControlHubMessage
    | ControlHubVisibleMessage
    | StartRecordingMessage
    | StopRecordingMessage
    | PauseRecordingMessage
    | ResumeRecordingMessage
    | CancelRecordingMessage
    | RestartRecordingMessage
    | RecordingStatusMessage
    | RecordingErrorMessage
    | RecordingCompleteMessage;

// Type-safe message sender
export function sendMessageToTab(tabId: number, message: ExtensionMessage): Promise<void> {
    return chrome.tabs.sendMessage(tabId, message);
}

export function sendMessageToBackground(message: ExtensionMessage): Promise<unknown> {
    return chrome.runtime.sendMessage(message);
}

// Type guard
export function isExtensionMessage(message: unknown): message is ExtensionMessage {
    return (
        typeof message === 'object' &&
        message !== null &&
        'type' in message &&
        typeof (message as { type: unknown }).type === 'string'
    );
}
