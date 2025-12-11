// LoomKiller Main App Component
// Manages recording state and renders Control Hub or Bubble

import React, { useState, useCallback } from 'react';
import ControlHub from './components/ControlHub';
import Bubble from './components/Bubble';
import { MESSAGE_TYPES, type RecordingConfig } from '../lib/messages';
import { recordingManager } from './RecordingManager';

interface AppProps {
  visible: boolean;
  onVisibilityChange: (visible: boolean) => void;
}

type RecordingState = 'idle' | 'recording' | 'paused';

const App: React.FC<AppProps> = ({ visible, onVisibilityChange }) => {
  const [recordingState, setRecordingState] = useState<RecordingState>('idle');
  const [duration, setDuration] = useState(0);
  const [config, setConfig] = useState<RecordingConfig>({
    cameraDeviceId: null,
    micDeviceId: null,
    includeSystemAudio: true,
    gradientType: 'gradient-purple',
    blurIntensity: 10,
  });

  const handleClose = useCallback(() => {
    onVisibilityChange(false);
  }, [onVisibilityChange]);

  const handleStartRecording = useCallback(async () => {
    console.log('[LoomKiller] Starting recording with config:', config);
    
    const success = await recordingManager.startRecording(config, {
      onRecordingStarted: () => {
        console.log('[LoomKiller] Recording started callback');
        setRecordingState('recording');
        setDuration(0);
      },
      onRecordingStopped: (blobUrl) => {
        console.log('[LoomKiller] Recording stopped callback, url:', blobUrl);
        setRecordingState('idle');
        setDuration(0);
        onVisibilityChange(false);
      },
      onRecordingError: (error) => {
        console.error('[LoomKiller] Recording error:', error);
        setRecordingState('idle');
        setDuration(0);
        alert('Recording error: ' + error);
      },
      onDurationUpdate: (seconds) => {
        setDuration(seconds);
      },
    });

    if (!success) {
      console.log('[LoomKiller] Recording failed to start');
    }

    // Notify background (optional, for badge updates)
    chrome.runtime.sendMessage({
      type: MESSAGE_TYPES.RECORDING_STATUS,
      status: 'recording',
    }).catch(() => {});
  }, [config, onVisibilityChange]);

  const handleStopRecording = useCallback(() => {
    console.log('[LoomKiller] Stopping recording');
    recordingManager.stopRecording();
    
    // Notify background
    chrome.runtime.sendMessage({
      type: MESSAGE_TYPES.RECORDING_STATUS,
      status: 'idle',
    }).catch(() => {});
  }, []);

  const handlePauseRecording = useCallback(() => {
    if (recordingState === 'recording') {
      recordingManager.pauseRecording();
      setRecordingState('paused');
    } else if (recordingState === 'paused') {
      recordingManager.resumeRecording();
      setRecordingState('recording');
    }
  }, [recordingState]);

  const handleCancelRecording = useCallback(() => {
    console.log('[LoomKiller] Canceling recording');
    recordingManager.cancelRecording();
    setRecordingState('idle');
    setDuration(0);
    
    // Notify background
    chrome.runtime.sendMessage({
      type: MESSAGE_TYPES.RECORDING_STATUS,
      status: 'idle',
    }).catch(() => {});
  }, []);

  const handleRestartRecording = useCallback(async () => {
    recordingManager.cancelRecording();
    setDuration(0);
    
    // Small delay then restart
    setTimeout(() => {
      handleStartRecording();
    }, 100);
  }, [handleStartRecording]);

  const handleConfigChange = useCallback((key: keyof RecordingConfig, value: string | number | boolean | null) => {
    setConfig(prev => ({ ...prev, [key]: value }));
  }, []);

  // Don't render anything if not visible and not recording
  if (!visible && recordingState === 'idle') {
    return null;
  }

  // Show Bubble when recording or paused
  if (recordingState !== 'idle') {
    return (
      <Bubble
        cameraDeviceId={config.cameraDeviceId}
        gradientType={config.gradientType}
        isRecording={recordingState === 'recording'}
        isPaused={recordingState === 'paused'}
        duration={duration}
        onStop={handleStopRecording}
        onPause={handlePauseRecording}
        onCancel={handleCancelRecording}
        onRestart={handleRestartRecording}
      />
    );
  }

  // Show Control Hub when visible and idle
  return (
    <ControlHub
      config={config}
      onConfigChange={handleConfigChange}
      onStartRecording={handleStartRecording}
      onClose={handleClose}
    />
  );
};

export default App;

