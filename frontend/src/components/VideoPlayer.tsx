import { useRef, useEffect, useState, useCallback } from 'react';
import { Play, Pause, Volume2, VolumeX, Maximize } from 'lucide-react';
import { cn } from '../lib/utils';
import { useStore } from '../store/useStore';
import { api } from '../lib/api';

function formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function VideoPlayer() {
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    const [isMuted, setIsMuted] = useState(false);
    const [volume, setVolume] = useState(1);
    const [showControls, setShowControls] = useState(true);
    const [lastAction, setLastAction] = useState<'play' | 'pause' | 'seek' | null>(null);

    const {
        videoUrl,
        videoId,
        currentTime,
        duration,
        isPlaying,
        setCurrentTime,
        setDuration,
        setIsPlaying,
        violations,
        selectedViolationId,
        mode,
        isDrawing,
        setIsDrawing,
        drawingBox,
        setDrawingBox,
        addViolation,
    } = useStore();

    const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);

    // Sync video time with store
    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        const handleTimeUpdate = () => setCurrentTime(video.currentTime);
        const handleDurationChange = () => setDuration(video.duration);
        const handlePlay = () => setIsPlaying(true);
        const handlePause = () => setIsPlaying(false);

        video.addEventListener('timeupdate', handleTimeUpdate);
        video.addEventListener('durationchange', handleDurationChange);
        video.addEventListener('play', handlePlay);
        video.addEventListener('pause', handlePause);

        // Set initial state
        if (video.duration) setDuration(video.duration);
        setIsPlaying(!video.paused);

        return () => {
            video.removeEventListener('timeupdate', handleTimeUpdate);
            video.removeEventListener('durationchange', handleDurationChange);
            video.removeEventListener('play', handlePlay);
            video.removeEventListener('pause', handlePause);
        };
    }, [videoUrl]);

    // Sync store time back to video (e.g. for timeline seeking)
    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;
        if (Math.abs(video.currentTime - currentTime) > 0.1) {
            video.currentTime = currentTime;
        }
    }, [currentTime]);

    // Sync canvas size with video element
    useEffect(() => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas) return;

        const observer = new ResizeObserver(() => {
            canvas.width = video.clientWidth;
            canvas.height = video.clientHeight;
            canvas.style.width = `${video.clientWidth}px`;
            canvas.style.height = `${video.clientHeight}px`;
        });

        observer.observe(video);
        return () => observer.disconnect();
    }, [videoUrl]);

    // Auto-hide controls in fullscreen
    useEffect(() => {
        if (!showControls || !document.fullscreenElement) return;

        const timer = setTimeout(() => {
            setShowControls(false);
        }, 3000);

        return () => clearTimeout(timer);
    }, [showControls]);

    // Global keyboard shortcuts
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Ignore if user is typing in an input
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

            const video = videoRef.current;
            if (!video) return;

            switch (e.code) {
                case 'Space':
                case 'KeyK':
                    e.preventDefault();
                    togglePlay();
                    break;
                case 'ArrowLeft':
                case 'KeyJ':
                    e.preventDefault();
                    video.currentTime = Math.max(0, video.currentTime - (e.code === 'KeyJ' ? 10 : 2));
                    break;
                case 'ArrowRight':
                case 'KeyL':
                    e.preventDefault();
                    video.currentTime = Math.min(video.duration, video.currentTime + (e.code === 'KeyL' ? 10 : 2));
                    break;
                case 'KeyF':
                    e.preventDefault();
                    toggleFullscreen();
                    break;
                case 'KeyM':
                    e.preventDefault();
                    setIsMuted(!isMuted);
                    break;
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isMuted, isPlaying]);

    // Draw bounding boxes on canvas
    useEffect(() => {
        const canvas = canvasRef.current;
        const video = videoRef.current;
        if (!canvas || !video) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const draw = () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            // Draw violation boxes
            violations.forEach((v) => {
                if (!v.rough_bbox) return;
                if (currentTime < v.time_range.start || currentTime > v.time_range.end) return;

                const { x, y, w, h } = v.rough_bbox;
                const boxX = x * canvas.width;
                const boxY = y * canvas.height;
                const boxW = w * canvas.width;
                const boxH = h * canvas.height;

                const isSelected = v.id === selectedViolationId;

                ctx.strokeStyle = isSelected ? '#3b82f6' : '#ef4444';
                ctx.lineWidth = isSelected ? 3 : 2;
                ctx.setLineDash(isSelected ? [] : [5, 5]);
                ctx.strokeRect(boxX, boxY, boxW, boxH);

                // Label
                ctx.fillStyle = isSelected ? '#3b82f6' : '#ef4444';
                ctx.font = '12px Inter, sans-serif';
                ctx.fillText(v.type.replace('_', ' '), boxX, boxY - 5);
            });

            // Draw current drawing box
            if (drawingBox) {
                const { x, y, w, h } = drawingBox;
                ctx.strokeStyle = '#22c55e';
                ctx.lineWidth = 2;
                ctx.setLineDash([]);
                ctx.strokeRect(
                    x * canvas.width,
                    y * canvas.height,
                    w * canvas.width,
                    h * canvas.height
                );
            }
        };

        draw();
    }, [violations, selectedViolationId, currentTime, drawingBox]);

    // Handle manual drawing
    const handleMouseDown = useCallback((e: React.MouseEvent) => {
        if (mode !== 'manual') return;

        const rect = canvasRef.current?.getBoundingClientRect();
        if (!rect) return;

        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;

        setDrawStart({ x, y });
        setIsDrawing(true);
    }, [mode]);

    const handleMouseMove = useCallback((e: React.MouseEvent) => {
        if (!isDrawing || !drawStart) return;

        const rect = canvasRef.current?.getBoundingClientRect();
        if (!rect) return;

        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;

        setDrawingBox({
            x: Math.min(drawStart.x, x),
            y: Math.min(drawStart.y, y),
            w: Math.abs(x - drawStart.x),
            h: Math.abs(y - drawStart.y),
        });
    }, [isDrawing, drawStart]);

    const handleMouseUp = useCallback(async () => {
        if (!isDrawing || !drawingBox || !videoId) {
            setIsDrawing(false);
            setDrawingBox(null);
            setDrawStart(null);
            return;
        }

        // Create a new user action
        const newViolation = {
            id: `user_${Date.now()}`,
            type: 'user_defined' as const,
            time_range: { start: currentTime, end: Math.min(currentTime + 2, duration) },
            recommended_action: 'blur' as const,
            confidence: 1.0,
            rough_bbox: drawingBox,
            explanation: 'User-defined region',
            is_user_action: true,
        };

        addViolation(newViolation);

        // Send to backend
        try {
            await api.addManualAction(videoId, {
                time_range: newViolation.time_range,
                bbox: drawingBox,
                action: 'blur',
            });
        } catch (error) {
            console.error('Failed to add manual action:', error);
        }

        setIsDrawing(false);
        setDrawingBox(null);
        setDrawStart(null);
    }, [isDrawing, drawingBox, videoId, currentTime, duration]);

    const togglePlay = () => {
        if (videoRef.current) {
            if (isPlaying) {
                videoRef.current.pause();
                setLastAction('pause');
            } else {
                videoRef.current.play();
                setLastAction('play');
            }
            setTimeout(() => setLastAction(null), 500);
        }
    };

    const toggleFullscreen = () => {
        if (!containerRef.current) return;
        if (!document.fullscreenElement) {
            containerRef.current.requestFullscreen();
        } else {
            document.exitFullscreen();
        }
    };

    const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
        const time = parseFloat(e.target.value);
        if (videoRef.current) {
            videoRef.current.currentTime = time;
        }
        setCurrentTime(time);
    };

    const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const vol = parseFloat(e.target.value);
        setVolume(vol);
        if (videoRef.current) {
            videoRef.current.volume = vol;
        }
        if (vol > 0 && isMuted) setIsMuted(false);
        if (vol === 0 && !isMuted) setIsMuted(true);
    };

    return (
        <div className="flex-1 flex flex-col bg-background">
            {/* Video container */}
            <div
                ref={containerRef}
                className="flex-1 relative flex items-center justify-center bg-black group overflow-hidden"
                onMouseMove={() => setShowControls(true)}
            >
                {videoUrl ? (
                    <>
                        <video
                            ref={videoRef}
                            src={videoUrl}
                            className="max-h-full max-w-full"
                            muted={isMuted}
                            onClick={togglePlay}
                        />
                        <canvas
                            ref={canvasRef}
                            className={cn(
                                "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2",
                                "pointer-events-auto",
                                mode === 'manual' && "cursor-crosshair",
                                mode === 'auto' && "cursor-pointer"
                            )}
                            onClick={mode === 'auto' ? togglePlay : undefined}
                            onMouseDown={handleMouseDown}
                            onMouseMove={handleMouseMove}
                            onMouseUp={handleMouseUp}
                            onMouseLeave={handleMouseUp}
                        />

                        {/* Status Overlay */}
                        {lastAction && (
                            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                <div className="bg-black/50 p-6 rounded-full animate-out fade-out zoom-out duration-500 fill-mode-forwards">
                                    {lastAction === 'play' ? (
                                        <Play className="w-12 h-12 text-white fill-white" />
                                    ) : (
                                        <Pause className="w-12 h-12 text-white fill-white" />
                                    )}
                                </div>
                            </div>
                        )}
                    </>
                ) : (
                    <div className="text-center">
                        <div className="w-16 h-16 rounded-full bg-surface flex items-center justify-center mx-auto mb-4">
                            <Play className="w-8 h-8 text-muted" />
                        </div>
                        <p className="text-muted">Upload a video to get started</p>
                    </div>
                )}
            </div>

            {/* Controls */}
            <div className={cn(
                "h-16 bg-surface border-t border-border flex items-center gap-4 px-4 transition-transform duration-300",
                !showControls && document.fullscreenElement && "translate-y-full"
            )}>
                <button
                    onClick={togglePlay}
                    disabled={!videoUrl}
                    className="p-2 rounded-full hover:bg-surface-hover disabled:opacity-50"
                >
                    {isPlaying ? (
                        <Pause className="w-5 h-5 text-white fill-white" />
                    ) : (
                        <Play className="w-5 h-5 text-white fill-white" />
                    )}
                </button>

                <div className="flex items-center gap-2 text-sm text-muted flex-1">
                    <span className="w-12 text-right tabular-nums">{formatTime(currentTime)}</span>
                    <input
                        type="range"
                        min={0}
                        max={duration || 100}
                        step={0.01}
                        value={currentTime}
                        onChange={handleSeek}
                        className="flex-1 h-1.5 bg-border rounded-full appearance-none cursor-pointer
              [&::-webkit-slider-thumb]:appearance-none
              [&::-webkit-slider-thumb]:w-3
              [&::-webkit-slider-thumb]:h-3
              [&::-webkit-slider-thumb]:rounded-full
              [&::-webkit-slider-thumb]:bg-primary
              hover:[&::-webkit-slider-thumb]:scale-125
              transition-all"
                    />
                    <span className="w-12 tabular-nums">{formatTime(duration)}</span>
                </div>

                <div className="flex items-center gap-2 group/volume">
                    <button
                        onClick={() => setIsMuted(!isMuted)}
                        className="p-2 rounded-full hover:bg-surface-hover"
                    >
                        {isMuted || volume === 0 ? (
                            <VolumeX className="w-5 h-5 text-muted" />
                        ) : (
                            <Volume2 className="w-5 h-5 text-white" />
                        )}
                    </button>
                    <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={isMuted ? 0 : volume}
                        onChange={handleVolumeChange}
                        className="w-0 group-hover/volume:w-20 transition-all h-1 bg-border rounded-full appearance-none cursor-pointer
                [&::-webkit-slider-thumb]:appearance-none
                [&::-webkit-slider-thumb]:w-3
                [&::-webkit-slider-thumb]:h-3
                [&::-webkit-slider-thumb]:rounded-full
                [&::-webkit-slider-thumb]:bg-white shadow-[0_0_10px_rgba(0,0,0,0.5)]"
                    />
                </div>

                <button
                    onClick={toggleFullscreen}
                    className="p-2 rounded-full hover:bg-surface-hover"
                >
                    <Maximize className="w-5 h-5 text-white" />
                </button>
            </div>
        </div>
    );
}
