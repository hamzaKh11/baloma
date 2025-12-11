// LoomKiller Bubble Component
// Draggable circular camera preview during recording

import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { GradientType } from '../../lib/messages';

interface BubbleProps {
  cameraDeviceId: string | null;
  gradientType: GradientType;
  isRecording: boolean;
  isPaused: boolean;
  duration: number;
  onStop: () => void;
  onPause: () => void;
  onCancel: () => void;
  onRestart: () => void;
}

const Bubble: React.FC<BubbleProps> = ({
  cameraDeviceId,
  gradientType,
  isRecording,
  isPaused,
  duration,
  onStop,
  onPause,
  onCancel,
  onRestart,
}) => {
  const [position, setPosition] = useState({ x: window.innerWidth - 170, y: window.innerHeight - 200 });
  const [isDragging, setIsDragging] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const dragOffset = useRef({ x: 0, y: 0 });

  // Format duration as MM:SS
  const formatDuration = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Start camera stream
  useEffect(() => {
    async function startCamera() {
      if (!cameraDeviceId) return;
      
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: cameraDeviceId },
          audio: false,
        });
        
        setCameraStream(stream);
        
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (error) {
        console.error('[LoomKiller] Error starting bubble camera:', error);
      }
    }
    
    startCamera();
    
    return () => {
      if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
      }
    };
  }, [cameraDeviceId]);

  // Drag handlers
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    
    setIsDragging(true);
    dragOffset.current = {
      x: e.clientX - position.x,
      y: e.clientY - position.y,
    };
  }, [position]);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDragging) return;
    
    const newX = Math.max(0, Math.min(window.innerWidth - 140, e.clientX - dragOffset.current.x));
    const newY = Math.max(0, Math.min(window.innerHeight - 170, e.clientY - dragOffset.current.y));
    
    setPosition({ x: newX, y: newY });
  }, [isDragging]);

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, handleMouseMove, handleMouseUp]);

  // Get gradient background
  const getGradientStyle = (): React.CSSProperties => {
    switch (gradientType) {
      case 'gradient-purple':
        return { background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' };
      case 'gradient-blue':
        return { background: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)' };
      case 'gradient-green':
        return { background: 'linear-gradient(135deg, #11998e 0%, #38ef7d 100%)' };
      case 'gradient-sunset':
        return { background: 'linear-gradient(135deg, #ff6b6b 0%, #feca57 100%)' };
      default:
        return { background: '#333' };
    }
  };

  return (
    <div
      ref={bubbleRef}
      className={`lk-bubble ${isRecording ? 'recording' : ''}`}
      style={{
        left: position.x,
        top: position.y,
        ...getGradientStyle(),
      }}
      onMouseDown={handleMouseDown}
    >
      {cameraDeviceId && (
        <video
          ref={videoRef}
          className="lk-bubble-video"
          autoPlay
          muted
          playsInline
        />
      )}
      
      {/* Controls overlay */}
      <div className="lk-bubble-controls">
        <button className="lk-bubble-btn stop" onClick={onStop} title="Stop">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
            <rect x="6" y="6" width="12" height="12" rx="1" />
          </svg>
        </button>
        
        <button className="lk-bubble-btn" onClick={onPause} title={isPaused ? 'Resume' : 'Pause'}>
          {isPaused ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <polygon points="8,5 19,12 8,19" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          )}
        </button>
        
        <button className="lk-bubble-btn" onClick={onCancel} title="Cancel">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
        
        <button className="lk-bubble-btn" onClick={onRestart} title="Restart">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M1 4v6h6" />
            <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
          </svg>
        </button>
      </div>
      
      {/* Timer */}
      <div className={`lk-bubble-timer ${isRecording ? 'recording' : ''}`}>
        {isPaused ? 'Paused' : formatDuration(duration)}
      </div>
    </div>
  );
};

export default Bubble;
