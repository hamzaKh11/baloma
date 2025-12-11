// LoomKiller Control Hub Component
// Pre-recording settings panel with live camera preview

import React, { useState, useEffect, useRef } from 'react';
import type { RecordingConfig, GradientType } from '../../lib/messages';

interface ControlHubProps {
  config: RecordingConfig;
  onConfigChange: (key: keyof RecordingConfig, value: string | number | boolean | null) => void;
  onStartRecording: () => void;
  onClose: () => void;
}

interface MediaDevice {
  deviceId: string;
  label: string;
}

const ControlHub: React.FC<ControlHubProps> = ({
  config,
  onConfigChange,
  onStartRecording,
  onClose,
}) => {
  const [cameras, setCameras] = useState<MediaDevice[]>([]);
  const [microphones, setMicrophones] = useState<MediaDevice[]>([]);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Fetch available media devices
  useEffect(() => {
    async function getDevices() {
      try {
        // Request permission first - we need to get a stream to trigger permission prompt
        console.log('[LoomKiller] Requesting camera/mic permissions...');
        const permissionStream = await navigator.mediaDevices.getUserMedia({ 
          video: true, 
          audio: true 
        });
        
        // IMPORTANT: Stop the permission stream tracks immediately
        permissionStream.getTracks().forEach(track => {
          console.log('[LoomKiller] Stopping permission track:', track.kind);
          track.stop();
        });
        
        console.log('[LoomKiller] Permissions granted, enumerating devices...');
        const devices = await navigator.mediaDevices.enumerateDevices();
        console.log('[LoomKiller] Found devices:', devices.length);
        
        const videoDevices = devices
          .filter(d => d.kind === 'videoinput')
          .map(d => ({ deviceId: d.deviceId, label: d.label || `Camera ${d.deviceId.slice(0, 8)}` }));
        
        const audioDevices = devices
          .filter(d => d.kind === 'audioinput')
          .map(d => ({ deviceId: d.deviceId, label: d.label || `Microphone ${d.deviceId.slice(0, 8)}` }));
        
        console.log('[LoomKiller] Cameras:', videoDevices.length, 'Mics:', audioDevices.length);
        
        setCameras(videoDevices);
        setMicrophones(audioDevices);
        
        // Set default devices
        if (videoDevices.length > 0 && !config.cameraDeviceId) {
          onConfigChange('cameraDeviceId', videoDevices[0].deviceId);
        }
        if (audioDevices.length > 0 && !config.micDeviceId) {
          console.log('[LoomKiller] Setting default mic:', audioDevices[0].label);
          onConfigChange('micDeviceId', audioDevices[0].deviceId);
        }
      } catch (error) {
        console.error('[LoomKiller] Error getting devices - permission may be denied:', error);
        // Try to enumerate devices anyway (will have empty labels)
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoDevices = devices
            .filter(d => d.kind === 'videoinput')
            .map(d => ({ deviceId: d.deviceId, label: d.label || `Camera ${d.deviceId.slice(0, 8)}` }));
          const audioDevices = devices
            .filter(d => d.kind === 'audioinput')
            .map(d => ({ deviceId: d.deviceId, label: d.label || `Microphone ${d.deviceId.slice(0, 8)}` }));
          setCameras(videoDevices);
          setMicrophones(audioDevices);
        } catch (e) {
          console.error('[LoomKiller] Cannot enumerate devices:', e);
        }
      }
    }
    
    getDevices();
  }, []);

  // Start camera preview
  useEffect(() => {
    async function startPreview() {
      if (!config.cameraDeviceId) return;
      
      // Stop existing stream
      if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
      }
      
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: config.cameraDeviceId },
          audio: false,
        });
        
        setCameraStream(stream);
        
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (error) {
        console.error('[LoomKiller] Error starting preview:', error);
      }
    }
    
    startPreview();
    
    return () => {
      if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
      }
    };
  }, [config.cameraDeviceId]);

  const handleClose = () => {
    setIsClosing(true);
    
    // Stop camera stream
    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());
    }
    
    setTimeout(onClose, 200);
  };

  const gradientOptions: { type: GradientType; className: string }[] = [
    { type: 'none', className: 'lk-gradient-none' },
    { type: 'blur', className: 'lk-gradient-blur' },
    { type: 'gradient-purple', className: 'lk-gradient-purple' },
    { type: 'gradient-blue', className: 'lk-gradient-blue' },
    { type: 'gradient-green', className: 'lk-gradient-green' },
    { type: 'gradient-sunset', className: 'lk-gradient-sunset' },
  ];

  return (
    <div className={`lk-control-hub ${isClosing ? 'closing' : ''}`}>
      {/* Header */}
      <div className="lk-header">
        <div className="lk-logo">
          <div className="lk-logo-icon">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <polygon points="10,8 16,12 10,16" fill="currentColor" />
            </svg>
          </div>
          <span className="lk-logo-text">LoomKiller</span>
        </div>
        <button className="lk-close-btn" onClick={handleClose}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {/* Camera Preview */}
      <div className="lk-preview">
        <div className="lk-preview-container">
          {config.cameraDeviceId ? (
            <video
              ref={videoRef}
              className="lk-preview-video"
              autoPlay
              muted
              playsInline
            />
          ) : (
            <div className="lk-preview-placeholder">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M23 7l-7 5 7 5V7z" />
                <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
              </svg>
            </div>
          )}
        </div>
      </div>

      {/* Settings */}
      <div className="lk-settings">
        {/* Camera Select */}
        <div className="lk-setting-row">
          <label className="lk-setting-label">Camera</label>
          <select
            className="lk-select"
            value={config.cameraDeviceId || ''}
            onChange={(e) => onConfigChange('cameraDeviceId', e.target.value || null)}
          >
            <option value="">No Camera</option>
            {cameras.map(cam => (
              <option key={cam.deviceId} value={cam.deviceId}>
                {cam.label}
              </option>
            ))}
          </select>
        </div>

        {/* Microphone Select */}
        <div className="lk-setting-row">
          <label className="lk-setting-label">Microphone</label>
          <select
            className="lk-select"
            value={config.micDeviceId || ''}
            onChange={(e) => onConfigChange('micDeviceId', e.target.value || null)}
          >
            <option value="">No Microphone</option>
            {microphones.map(mic => (
              <option key={mic.deviceId} value={mic.deviceId}>
                {mic.label}
              </option>
            ))}
          </select>
        </div>

        {/* Background Style */}
        <div className="lk-setting-row">
          <label className="lk-setting-label">Background Style</label>
          <div className="lk-gradient-options">
            {gradientOptions.map(opt => (
              <button
                key={opt.type}
                className={`lk-gradient-btn ${opt.className} ${config.gradientType === opt.type ? 'active' : ''}`}
                onClick={() => onConfigChange('gradientType', opt.type)}
                title={opt.type}
              />
            ))}
          </div>
        </div>

        {/* Blur Intensity */}
        {config.gradientType === 'blur' && (
          <div className="lk-setting-row">
            <label className="lk-setting-label">Blur Intensity: {config.blurIntensity}px</label>
            <input
              type="range"
              className="lk-slider"
              min="5"
              max="30"
              value={config.blurIntensity}
              onChange={(e) => onConfigChange('blurIntensity', Number(e.target.value))}
            />
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="lk-actions">
        <button className="lk-start-btn" onClick={onStartRecording}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="12" cy="12" r="10" />
          </svg>
          Start Recording
        </button>
      </div>
    </div>
  );
};

export default ControlHub;
