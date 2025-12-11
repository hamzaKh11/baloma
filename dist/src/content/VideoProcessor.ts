import { Muxer, ArrayBufferTarget } from 'mp4-muxer';

export interface VideoProcessorConfig {
    width: number;
    height: number;
    fps: number;
    bubbleSize: number;
    bubblePosition: { x: number; y: number };
    gradientType: string;
    blurIntensity: number;
}

type CodecConfig = {
    codec: string;
    muxerCodec: 'avc' | 'vp9';
    container: 'mp4' | 'webm';
};

export class VideoProcessor {
    private config: VideoProcessorConfig | null = null;
    private offscreenCanvas: OffscreenCanvas | null = null;
    private ctx: OffscreenCanvasRenderingContext2D | null = null;
    private videoEncoder: VideoEncoder | null = null;
    private audioEncoder: AudioEncoder | null = null;
    private muxer: Muxer<ArrayBufferTarget> | null = null;
    private frameCount = 0;
    private encodedChunks = 0;
    private audioChunks = 0;
    private audioFramesReceived = 0;
    private isRecording = false;
    private container: 'mp4' | 'webm' = 'mp4';
    private hasAudio = false;

    // Timestamp handling for sync
    private firstVideoTimestamp: number | null = null;
    private firstAudioTimestamp: number | null = null;

    async initialize(cfg: VideoProcessorConfig, audioTrack?: MediaStreamTrack, audioConfig?: { channels: number, sampleRate: number }) {
        this.config = cfg;
        this.frameCount = 0;
        this.encodedChunks = 0;
        this.audioChunks = 0;
        this.hasAudio = !!audioTrack;

        // Create OffscreenCanvas
        this.offscreenCanvas = new OffscreenCanvas(this.config.width, this.config.height);
        this.ctx = this.offscreenCanvas.getContext('2d', {
            alpha: false,
            desynchronized: true
        }) as OffscreenCanvasRenderingContext2D;

        if (!this.ctx) {
            throw new Error('Failed to get 2D context');
        }

        // Try different codecs
        const codecConfigs: CodecConfig[] = [
            { codec: 'avc1.42E01E', muxerCodec: 'avc', container: 'mp4' },
            { codec: 'avc1.4D401E', muxerCodec: 'avc', container: 'mp4' },
            { codec: 'avc1.42001f', muxerCodec: 'avc', container: 'mp4' },
            { codec: 'avc1.640028', muxerCodec: 'avc', container: 'mp4' },
            { codec: 'vp09.00.10.08', muxerCodec: 'vp9', container: 'webm' },
        ];

        const accelerationModes: HardwareAcceleration[] = ['prefer-hardware', 'prefer-software', 'no-preference'];

        let configured = false;
        let selectedCodec: CodecConfig | null = null;

        const createVideoEncoderHandlers = () => ({
            output: (chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) => {
                if (this.muxer) {
                    try {
                        this.muxer.addVideoChunk(chunk, meta);
                        this.encodedChunks++;
                    } catch (e) {
                        console.warn('[VideoProcessor] Video chunk error:', e);
                    }
                }
            },
            error: (error: DOMException) => {
                console.error('[VideoProcessor] VideoEncoder error:', error.message);
            },
        });

        // Try each codec
        for (const codecConfig of codecConfigs) {
            for (const acceleration of accelerationModes) {
                const encoderConfig: VideoEncoderConfig = {
                    codec: codecConfig.codec,
                    width: this.config.width,
                    height: this.config.height,
                    bitrate: 4_000_000,
                    framerate: this.config.fps,
                    latencyMode: 'realtime',
                    hardwareAcceleration: acceleration,
                };

                try {
                    const support = await VideoEncoder.isConfigSupported(encoderConfig);
                    if (!support.supported) continue;

                    this.videoEncoder = new VideoEncoder(createVideoEncoderHandlers());
                    await this.videoEncoder.configure(encoderConfig);
                    await new Promise(resolve => setTimeout(resolve, 50));

                    if (this.videoEncoder.state === 'configured') {
                        console.log(`[VideoProcessor] ✓ Video: ${codecConfig.codec} (${acceleration})`);
                        selectedCodec = codecConfig;
                        configured = true;
                        break;
                    }
                } catch (e) {
                    console.warn(`[VideoProcessor] ${codecConfig.codec} failed`);
                }
            }
            if (configured) break;
        }

        if (!configured || !selectedCodec) {
            throw new Error('No supported video codec found');
        }

        this.container = selectedCodec.container;

        // Configuration for Audio
        // Use passed config or defaults
        const audioChannels = audioConfig?.channels || 2;
        const audioSampleRate = audioConfig?.sampleRate || 48000;
        console.log(`[VideoProcessor] Audio Config: ${audioChannels} channels, ${audioSampleRate} Hz`);

        // STEP 1: Check if audio encoding is supported FIRST
        let audioSupported = false;
        if (audioTrack) {
            const encoderConfig: AudioEncoderConfig = {
                codec: 'mp4a.40.2',
                numberOfChannels: audioChannels,
                sampleRate: audioSampleRate,
                bitrate: 128000,
            };

            try {
                const support = await AudioEncoder.isConfigSupported(encoderConfig);
                audioSupported = support.supported === true;
                console.log('[VideoProcessor] AAC audio support:', audioSupported);
            } catch (e) {
                console.warn('[VideoProcessor] Audio codec check failed:', e);
            }
        }

        // STEP 2: Create muxer FIRST (before encoder, so output callback works)
        // Muxer MUST recognize the audio settings
        if (audioSupported) {
            this.muxer = new Muxer({
                target: new ArrayBufferTarget(),
                video: {
                    codec: selectedCodec.muxerCodec,
                    width: this.config.width,
                    height: this.config.height,
                },
                audio: {
                    codec: 'aac',
                    numberOfChannels: audioChannels,
                    sampleRate: audioSampleRate,
                },
                fastStart: 'in-memory',
                firstTimestampBehavior: 'offset',
            });
            console.log('[VideoProcessor] Muxer created with audio track');
        } else {
            this.muxer = new Muxer({
                target: new ArrayBufferTarget(),
                video: {
                    codec: selectedCodec.muxerCodec,
                    width: this.config.width,
                    height: this.config.height,
                },
                fastStart: 'in-memory',
                firstTimestampBehavior: 'offset',
            });
            console.log('[VideoProcessor] Muxer created (video only)');
        }

        // STEP 3: Now create audio encoder (muxer is ready)
        if (audioSupported && audioTrack) {
            try {
                this.audioEncoder = new AudioEncoder({
                    output: (chunk, meta) => {
                        if (this.muxer) {
                            try {
                                this.muxer.addAudioChunk(chunk, meta);
                                this.audioChunks++;
                                if (this.audioChunks === 1) {
                                    console.log('[VideoProcessor] First audio chunk added to muxer');
                                }
                            } catch (e) {
                                console.error('[VideoProcessor] Error adding audio chunk:', e);
                            }
                        }
                    },
                    error: (e) => console.error('[VideoProcessor] AudioEncoder error:', e.message),
                });

                await this.audioEncoder.configure({
                    codec: 'mp4a.40.2',
                    numberOfChannels: audioChannels,
                    sampleRate: audioSampleRate,
                    bitrate: 128000,
                });

                this.hasAudio = true;
                console.log('[VideoProcessor] ✓ Audio encoder configured and ready');
            } catch (e) {
                console.error('[VideoProcessor] Audio encoder setup failed:', e);
                this.hasAudio = false;
            }
        }

        this.isRecording = true;
        console.log(`[VideoProcessor] Initialized (audio: ${this.hasAudio})`);
    }

    processFrame(frameData: {
        screenBitmap: ImageBitmap;
        cameraBitmap?: ImageBitmap;
        timestamp: number;
    }) {
        const { screenBitmap, cameraBitmap, timestamp } = frameData;

        if (!this.ctx || !this.offscreenCanvas || !this.videoEncoder || !this.config || !this.isRecording) {
            screenBitmap.close();
            if (cameraBitmap) cameraBitmap.close();
            return;
        }

        if (this.videoEncoder.state !== 'configured') {
            screenBitmap.close();
            if (cameraBitmap) cameraBitmap.close();
            return;
        }

        try {
            // Timestamp handling
            const timestampMicros = Math.round(timestamp * 1000); // ms -> µs
            if (this.firstVideoTimestamp === null) {
                this.firstVideoTimestamp = timestampMicros;
                console.log('[VideoProcessor] First video timestamp:', this.firstVideoTimestamp);
            }
            const relativeTimestamp = timestampMicros - this.firstVideoTimestamp;

            // Draw screen
            this.ctx.drawImage(screenBitmap, 0, 0, this.config.width, this.config.height);

            // Encode frame
            const frame = new VideoFrame(this.offscreenCanvas, {
                timestamp: relativeTimestamp,
                duration: 1000000 / this.config.fps, // approximate duration 33ms
            });

            try {
                this.videoEncoder.encode(frame, { keyFrame: this.frameCount % 60 === 0 });
                this.frameCount++;
            } finally {
                frame.close();
            }
        } catch (e) {
            console.error('[VideoProcessor] Frame error:', e);
        } finally {
            screenBitmap.close();
            if (cameraBitmap) cameraBitmap.close();
        }
    }

    processAudio(audioData: AudioData) {
        if (!this.audioEncoder || this.audioEncoder.state !== 'configured') {
            if (this.audioFramesReceived === 0) {
                console.warn('[VideoProcessor] Audio encoder not ready, state:', this.audioEncoder?.state);
            }
            audioData.close();
            return;
        }

        try {
            // Timestamp handling
            if (this.firstAudioTimestamp === null) {
                this.firstAudioTimestamp = audioData.timestamp;
                console.log('[VideoProcessor] First audio timestamp:', this.firstAudioTimestamp);
            }

            const relativeTimestamp = audioData.timestamp - this.firstAudioTimestamp;

            // CRITICAL FIX: Properly copy ALL audio planes
            // AudioData in 'u8-planar', 's16-planar', 'f32-planar' stores channels in separate planes.
            // We must calculate total size and copy each plane to the correct offset.

            // 1. Calculate total buffer size required
            let totalSize = 0;
            const planeSizes: number[] = [];
            for (let i = 0; i < audioData.numberOfChannels; i++) {
                const size = audioData.allocationSize({ planeIndex: i });
                totalSize += size;
                planeSizes.push(size);
            }

            // 2. Allocate one large buffer for all data
            const buffer = new ArrayBuffer(totalSize);

            // 3. Copy each plane into the buffer
            let offset = 0;
            for (let i = 0; i < audioData.numberOfChannels; i++) {
                // Create a view into the destination buffer at the correct offset
                const destView = new Uint8Array(buffer, offset, planeSizes[i]);
                // Copy the specific plane
                audioData.copyTo(destView, { planeIndex: i, format: audioData.format ?? undefined });
                offset += planeSizes[i];
            }

            // 4. Create new AudioData with the full buffer
            const newAudioData = new AudioData({
                format: audioData.format ?? 'f32',
                sampleRate: audioData.sampleRate,
                numberOfFrames: audioData.numberOfFrames,
                numberOfChannels: audioData.numberOfChannels,
                timestamp: relativeTimestamp,
                data: buffer,
            });

            this.audioEncoder.encode(newAudioData);
            newAudioData.close();

            this.audioFramesReceived++;

            // Log first frame and every 100th frame
            if (this.audioFramesReceived === 1) {
                console.log('[VideoProcessor] First audio frame ENCODED (rel ts: 0). Channels:', audioData.numberOfChannels, 'Total Size:', totalSize);
            } else if (this.audioFramesReceived % 100 === 0) {
                console.log('[VideoProcessor] Audio frames encoded:', this.audioFramesReceived, 'chunks output:', this.audioChunks);
            }
        } catch (e) {
            console.warn('[VideoProcessor] Audio encode error:', e);
        } finally {
            // Always close the input regular frame
            audioData.close();
        }
    }

    async finalize(): Promise<Blob | null> {
        this.isRecording = false;
        console.log('[VideoProcessor] Finalizing...', {
            frames: this.frameCount,
            videoChunks: this.encodedChunks,
            audioFramesReceived: this.audioFramesReceived,
            audioChunksOutput: this.audioChunks,
        });

        const videoEncoder = this.videoEncoder;
        const audioEncoder = this.audioEncoder;
        const muxer = this.muxer;
        const chunks = this.encodedChunks;
        const container = this.container;

        this.videoEncoder = null;
        this.audioEncoder = null;
        this.muxer = null;
        this.offscreenCanvas = null;
        this.ctx = null;
        this.config = null;
        this.frameCount = 0;
        this.encodedChunks = 0;
        this.audioChunks = 0;

        try {
            // Flush video
            if (videoEncoder && videoEncoder.state !== 'closed') {
                try { await videoEncoder.flush(); } catch { }
                try { videoEncoder.close(); } catch { }
            }

            // Flush audio
            if (audioEncoder && audioEncoder.state !== 'closed') {
                try { await audioEncoder.flush(); } catch { }
                try { audioEncoder.close(); } catch { }
            }

            if (!muxer || chunks === 0) {
                console.error('[VideoProcessor] No frames encoded');
                return null;
            }

            muxer.finalize();
            const buffer = (muxer.target as ArrayBufferTarget).buffer;
            const mimeType = container === 'webm' ? 'video/webm' : 'video/mp4';
            console.log(`[VideoProcessor] Created ${mimeType}, size: ${buffer.byteLength}`);
            return new Blob([buffer], { type: mimeType });

        } catch (e) {
            console.error('[VideoProcessor] Finalize error:', e);
            return null;
        }
    }

    updateBubblePosition(x: number, y: number) {
        if (this.config) {
            this.config.bubblePosition = { x, y };
        }
    }

    getContainer(): string {
        return this.container;
    }

    hasAudioTrack(): boolean {
        return this.hasAudio;
    }
}
