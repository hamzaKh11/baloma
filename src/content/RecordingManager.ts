// LoomKiller Recording Manager
// Handles screen capture, camera, and recording coordination via VideoProcessor (Video Encoding in Main Thread)

import { type RecordingConfig } from '../lib/messages';
import { VideoProcessor } from './VideoProcessor';

export interface RecordingCallbacks {
    onRecordingStarted: () => void;
    onRecordingStopped: (blobUrl: string) => void;
    onRecordingError: (error: string) => void;
    onDurationUpdate: (seconds: number) => void;
}

class RecordingManager {
    private screenStream: MediaStream | null = null;
    private cameraStream: MediaStream | null = null;
    private micStream: MediaStream | null = null;

    // Video elements for frame extraction
    private screenVideo: HTMLVideoElement | null = null;
    private cameraVideo: HTMLVideoElement | null = null;

    private videoProcessor: VideoProcessor | null = null;
    private isRecording = false;
    private isPaused = false;
    private startTime = 0;
    private durationInterval: number | null = null;
    private frameInterval: number | null = null;
    private callbacks: RecordingCallbacks | null = null;

    // Audio context for mixing
    private audioContext: AudioContext | null = null;

    // Default config values
    private readonly FPS = 30;
    private readonly WIDTH = 1920;
    private readonly HEIGHT = 1080;

    async startRecording(config: RecordingConfig, callbacks: RecordingCallbacks): Promise<boolean> {
        this.callbacks = callbacks;
        this.cleanup(); // Ensure clean state

        try {
            console.log('[LoomKiller Recording] Starting recording pipeline...');

            // 1. Capture Screen with optional system audio
            this.screenStream = await navigator.mediaDevices.getDisplayMedia({
                video: {
                    width: { ideal: this.WIDTH },
                    height: { ideal: this.HEIGHT },
                    frameRate: { ideal: this.FPS },
                },
                audio: config.includeSystemAudio,
            });

            // 2. Capture Camera (if requested) - for preview bubble on page
            if (config.cameraDeviceId) {
                try {
                    this.cameraStream = await navigator.mediaDevices.getUserMedia({
                        video: {
                            deviceId: config.cameraDeviceId,
                            width: { ideal: 640 },
                            height: { ideal: 480 }
                        },
                        audio: false,
                    });
                } catch (e) {
                    console.warn('[LoomKiller Recording] Camera failed:', e);
                }
            }

            // 3. Capture Mic (if requested)
            if (config.micDeviceId) {
                try {
                    this.micStream = await navigator.mediaDevices.getUserMedia({
                        audio: {
                            deviceId: config.micDeviceId,
                            echoCancellation: true,
                            noiseSuppression: true,
                            sampleRate: 48000,
                        }
                    });
                } catch (e) {
                    console.warn('[LoomKiller Recording] Mic failed:', e);
                }
            }

            // 4. Mix audio sources using Web Audio API
            let mixedAudioTrack: MediaStreamTrack | undefined;
            this.audioContext = new AudioContext({ sampleRate: 48000 });
            await this.audioContext.resume(); // Ensure context is running
            const destination = this.audioContext.createMediaStreamDestination();
            destination.channelCount = 2; // Force stereo output for mixing consistency
            destination.channelCountMode = 'explicit';
            let hasAudio = false;

            // Add system audio from screen share
            const systemAudioTracks = this.screenStream.getAudioTracks();
            if (systemAudioTracks.length > 0) {
                const systemSource = this.audioContext.createMediaStreamSource(
                    new MediaStream([systemAudioTracks[0]])
                );
                systemSource.connect(destination);
                hasAudio = true;
                console.log('[LoomKiller] System audio connected (Track:', systemAudioTracks[0].label, ')');
            }

            // Add mic audio
            if (this.micStream) {
                const micTracks = this.micStream.getAudioTracks();
                if (micTracks.length > 0) {
                    const micSource = this.audioContext.createMediaStreamSource(
                        new MediaStream([micTracks[0]])
                    );
                    micSource.connect(destination);
                    hasAudio = true;
                    console.log('[LoomKiller] Mic audio connected (Track:', micTracks[0].label, ')');
                }
            }

            // Resume context after connections to ensure it's active
            if (this.audioContext.state === 'suspended') {
                await this.audioContext.resume();
                console.log('[LoomKiller] AudioContext resumed, state:', this.audioContext.state);
            }

            let audioConfig = { channels: 2, sampleRate: 48000 };

            if (hasAudio) {
                mixedAudioTrack = destination.stream.getAudioTracks()[0];
                const settings = mixedAudioTrack.getSettings();
                audioConfig = {
                    channels: settings.channelCount || 2,
                    sampleRate: settings.sampleRate || 48000
                };
                console.log('[LoomKiller] Mixed audio track created. Settings:', audioConfig, 'Enabled:', mixedAudioTrack.enabled, 'Muted:', mixedAudioTrack.muted);
            }

            // 5. Initialize VideoProcessor (pass mixed audio track and config)
            this.videoProcessor = new VideoProcessor();
            await this.videoProcessor.initialize({
                width: this.WIDTH,
                height: this.HEIGHT,
                fps: this.FPS,
                bubbleSize: 300,
                bubblePosition: { x: this.WIDTH - 350, y: this.HEIGHT - 350 },
                gradientType: config.gradientType,
                blurIntensity: config.blurIntensity,
            }, mixedAudioTrack, audioConfig);

            // 6. Setup Video Elements
            this.screenVideo = document.createElement('video');
            this.screenVideo.muted = true;
            this.screenVideo.playsInline = true;
            this.screenVideo.srcObject = this.screenStream;
            await this.waitForVideoReady(this.screenVideo);

            if (this.cameraStream) {
                this.cameraVideo = document.createElement('video');
                this.cameraVideo.muted = true;
                this.cameraVideo.playsInline = true;
                this.cameraVideo.srcObject = this.cameraStream;
                await this.waitForVideoReady(this.cameraVideo);
            }

            // 7. Start Frame Loop
            this.startFrameLoop();

            // 8. Start Audio Processing (if audio available)
            if (mixedAudioTrack && this.videoProcessor.hasAudioTrack()) {
                this.startAudioProcessing(mixedAudioTrack);
            }

            // 9. Handle Screen Share Stop
            this.screenStream.getVideoTracks()[0].onended = () => {
                if (this.isRecording) this.stopRecording();
            };

            this.isRecording = true;
            this.startTime = Date.now();
            this.startDurationTimer();

            this.callbacks.onRecordingStarted();
            return true;

        } catch (error) {
            console.error('[LoomKiller Recording] Failed to start:', error);
            this.cleanup();
            this.callbacks?.onRecordingError(error instanceof Error ? error.message : 'Startup failed');
            return false;
        }
    }

    /**
     * Wait for video element to be ready for playback.
     * This avoids the "play() request was interrupted" error.
     */
    private waitForVideoReady(video: HTMLVideoElement): Promise<void> {
        return new Promise((resolve, reject) => {
            // If video is already ready, resolve immediately
            if (video.readyState >= 2) {
                video.play().then(() => resolve()).catch(reject);
                return;
            }

            const timeout = setTimeout(() => {
                reject(new Error('Video element timed out'));
            }, 10000);

            const onCanPlay = () => {
                clearTimeout(timeout);
                video.removeEventListener('canplay', onCanPlay);
                video.removeEventListener('error', onError);
                video.play()
                    .then(() => resolve())
                    .catch(reject);
            };

            const onError = () => {
                clearTimeout(timeout);
                video.removeEventListener('canplay', onCanPlay);
                video.removeEventListener('error', onError);
                reject(new Error('Video element error'));
            };

            video.addEventListener('canplay', onCanPlay);
            video.addEventListener('error', onError);
        });
    }

    private startAudioProcessing(audioTrack: MediaStreamTrack) {
        // Use MediaStreamTrackProcessor if available (Chrome 94+)
        if ('MediaStreamTrackProcessor' in window) {
            try {
                // @ts-ignore - MediaStreamTrackProcessor is not in TypeScript types yet
                const processor = new MediaStreamTrackProcessor({ track: audioTrack });
                const reader = processor.readable.getReader();
                let audioFrameCount = 0;

                const processAudio = async () => {
                    console.log('[LoomKiller] Audio processing loop started');
                    while (this.isRecording && this.videoProcessor) {
                        try {
                            const { value, done } = await reader.read();
                            if (done) {
                                console.log('[LoomKiller] Audio stream ended');
                                break;
                            }
                            if (value && this.videoProcessor) {
                                this.videoProcessor.processAudio(value);
                                audioFrameCount++;
                                if (audioFrameCount % 500 === 0) {
                                    console.log('[LoomKiller] Audio frames sent:', audioFrameCount);
                                }
                            }
                        } catch (e) {
                            console.warn('[LoomKiller] Audio read error:', e);
                            break;
                        }
                    }
                    console.log('[LoomKiller] Audio processing ended, total frames:', audioFrameCount);
                };

                processAudio();
                console.log('[LoomKiller] Audio processing started');
            } catch (e) {
                console.warn('[LoomKiller] MediaStreamTrackProcessor not available:', e);
            }
        } else {
            console.warn('[LoomKiller] MediaStreamTrackProcessor not supported');
        }
    }

    private startFrameLoop() {
        if (this.frameInterval) clearInterval(this.frameInterval);

        // Run at targeted FPS
        const intervalMs = 1000 / this.FPS;

        this.frameInterval = window.setInterval(async () => {
            if (!this.videoProcessor || !this.isRecording || this.isPaused || !this.screenVideo) return;

            // Skip if screen video is not ready
            if (this.screenVideo.readyState < 2 || this.screenVideo.videoWidth === 0) return;

            try {
                // Capture screen frame (the preview bubble is visible on screen and will be captured)
                const screenBitmap = await createImageBitmap(this.screenVideo);

                this.videoProcessor.processFrame({
                    screenBitmap,
                    timestamp: performance.now(),
                });

            } catch (err) {
                console.warn('[LoomKiller Recording] Frame capture error:', err);
            }

        }, intervalMs);
    }

    async stopRecording(): Promise<void> {
        if (!this.isRecording || !this.videoProcessor) return;

        console.log('[LoomKiller Recording] Stopping...');
        this.isRecording = false;
        this.isPaused = false;

        if (this.frameInterval) {
            clearInterval(this.frameInterval);
            this.frameInterval = null;
        }

        // Finalize processing
        try {
            const blob = await this.videoProcessor.finalize();
            if (blob) {
                this.handleRecordingComplete(blob);
            } else {
                this.callbacks?.onRecordingError('Failed to generate recording blob');
            }
        } catch (error) {
            console.error('[LoomKiller Recording] Finalize error:', error);
            this.callbacks?.onRecordingError(error instanceof Error ? error.message : 'Stop failed');
        } finally {
            this.cleanup();
        }
    }

    pauseRecording() {
        if (this.isRecording && !this.isPaused) {
            this.isPaused = true;
        }
    }

    resumeRecording() {
        if (this.isRecording && this.isPaused) {
            this.isPaused = false;
        }
    }

    cancelRecording() {
        this.isRecording = false;
        this.isPaused = false;
        this.cleanup();
    }

    private startDurationTimer() {
        if (this.durationInterval) clearInterval(this.durationInterval);
        this.durationInterval = window.setInterval(() => {
            if (this.isRecording && !this.isPaused) {
                const seconds = Math.floor((Date.now() - this.startTime) / 1000);
                this.callbacks?.onDurationUpdate(seconds);
            }
        }, 1000);
    }

    private handleRecordingComplete(blob: Blob) {
        console.log('[LoomKiller Recording] Complete:', blob.size, 'bytes', blob.type);
        const blobUrl = URL.createObjectURL(blob);

        // Download
        const a = document.createElement('a');
        a.href = blobUrl;
        const extension = blob.type.includes('webm') ? 'webm' : 'mp4';
        a.download = `LoomKiller_${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`;
        a.click();

        this.callbacks?.onRecordingStopped(blobUrl);
    }

    private cleanup() {
        // Stop all streams
        if (this.screenStream) {
            this.screenStream.getTracks().forEach(t => t.stop());
            this.screenStream = null;
        }
        if (this.cameraStream) {
            this.cameraStream.getTracks().forEach(t => t.stop());
            this.cameraStream = null;
        }
        if (this.micStream) {
            this.micStream.getTracks().forEach(t => t.stop());
            this.micStream = null;
        }

        // Close audio context
        if (this.audioContext) {
            this.audioContext.close().catch(() => { });
            this.audioContext = null;
        }

        // Clear video elements
        this.screenVideo = null;
        this.cameraVideo = null;

        // Clear intervals
        if (this.frameInterval) {
            clearInterval(this.frameInterval);
            this.frameInterval = null;
        }
        if (this.durationInterval) {
            clearInterval(this.durationInterval);
            this.durationInterval = null;
        }

        this.videoProcessor = null;
    }

    getCameraStream(): MediaStream | null {
        return this.cameraStream;
    }

    getIsRecording(): boolean {
        return this.isRecording;
    }

    getIsPaused(): boolean {
        return this.isPaused;
    }
}

export const recordingManager = new RecordingManager();
