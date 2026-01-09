import { useRef, useEffect, useState, useCallback } from 'react';
import { Play, Pause, Volume2, VolumeX, Maximize } from 'lucide-react';
import { Timeline } from './Timeline';
import { cn } from '../lib/utils';
import { useStore } from '../store/useStore';
import { api } from '../lib/api';
import type { Violation, ViolationType, ActionType } from '../types';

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
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [lastAction, setLastAction] = useState<'play' | 'pause' | 'seek' | null>(null);

    // Manual action states
    const [showActionPopover, setShowActionPopover] = useState(false);
    const [popoverPosition, setPopoverPosition] = useState<{ x: number; y: number } | null>(null);
    const [replacementText, setReplacementText] = useState('');
    const [boxToConfirm, setBoxToConfirm] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
    const [actionFeedback, setActionFeedback] = useState<string | null>(null);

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

    // Track fullscreen status
    useEffect(() => {
        const handleFullscreenChange = () => {
            setIsFullscreen(!!document.fullscreenElement);
        };
        document.addEventListener('fullscreenchange', handleFullscreenChange);
        return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
    }, []);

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
        if (!showControls || !isFullscreen) return;

        const timer = setTimeout(() => {
            setShowControls(false);
        }, 3000);

        return () => clearTimeout(timer);
    }, [showControls, isFullscreen]);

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
                case 'Escape':
                    // Close popover on escape
                    if (showActionPopover) {
                        setShowActionPopover(false);
                        setBoxToConfirm(null);
                        setDrawingBox(null);
                        setPopoverPosition(null);
                    }
                    break;
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isMuted, isPlaying, showActionPopover]);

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

            // Draw current drawing box OR boxToConfirm (while popover is open)
            const activeBox = drawingBox || boxToConfirm;
            if (activeBox) {
                const { x, y, w, h } = activeBox;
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
    }, [violations, selectedViolationId, currentTime, drawingBox, boxToConfirm]);

    // Handle manual drawing
    const handleMouseDown = useCallback((e: React.MouseEvent) => {
        if (mode !== 'manual') return;
        if (showActionPopover) return; // Don't start drawing if popover is open

        const rect = canvasRef.current?.getBoundingClientRect();
        if (!rect) return;

        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;

        setDrawStart({ x, y });
        setIsDrawing(true);
    }, [mode, showActionPopover]);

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

    const handleMouseUp = useCallback((e: React.MouseEvent) => {
        if (!isDrawing) return;

        setIsDrawing(false);

        // Check if we have a valid box (minimum size)
        if (!drawingBox || drawingBox.w < 0.02 || drawingBox.h < 0.02) {
            setDrawingBox(null);
            setDrawStart(null);
            return;
        }

        if (!videoId) {
            console.error('No video ID available');
            setDrawingBox(null);
            setDrawStart(null);
            return;
        }

        // Store the box locally before clearing the store
        setBoxToConfirm({ ...drawingBox });
        setPopoverPosition({ x: e.clientX, y: e.clientY });
        setShowActionPopover(true);
        setDrawingBox(null); // Clear the store's drawing box
        setDrawStart(null);

        if (videoRef.current) videoRef.current.pause();
    }, [isDrawing, drawingBox, videoId]);

    const confirmAction = async (actionType: ActionType) => {
        if (!boxToConfirm || !videoId) {
            console.error('Missing boxToConfirm or videoId', { boxToConfirm, videoId });
            return;
        }

        // Show feedback immediately
        setActionFeedback(`Adding ${actionType}...`);

        const type: ViolationType = actionType === 'replace' ? 'brand_logo' : (actionType === 'mute' ? 'profanity' : 'user_defined');

        const newViolation: Violation = {
            id: `user_${Date.now()}`,
            type: type,
            time_range: { start: currentTime, end: Math.min(currentTime + 2, duration || currentTime + 2) },
            recommended_action: actionType,
            confidence: 1.0,
            rough_bbox: boxToConfirm,
            explanation: `User-defined ${actionType}${actionType === 'replace' ? `: ${replacementText}` : ''}`,
            is_user_action: true,
        };

        // Add to local store first for immediate UI feedback
        addViolation(newViolation);

        try {
            await api.addManualAction(videoId, {
                time_range: newViolation.time_range,
                bbox: boxToConfirm,
                action: actionType,
                replacement_description: actionType === 'replace' ? replacementText : undefined,
            });
            setActionFeedback(`✓ ${actionType} added!`);
        } catch (error) {
            console.error('Failed to add manual action:', error);
            setActionFeedback(`✗ Failed to add`);
        }

        // Close popover after brief feedback
        setTimeout(() => {
            setShowActionPopover(false);
            setPopoverPosition(null);
            setBoxToConfirm(null);
            setReplacementText('');
            setActionFeedback(null);
        }, 500);
    };

    const cancelAction = () => {
        setShowActionPopover(false);
        setPopoverPosition(null);
        setBoxToConfirm(null);
        setReplacementText('');
        setActionFeedback(null);
    };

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
            containerRef.current.requestFullscreen({ navigationUI: 'hide' });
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
        <div
            ref={containerRef}
            className="flex-1 flex flex-col bg-background overflow-hidden relative group"
            onMouseMove={() => setShowControls(true)}
        >
            {/* Video container */}
            <div className="flex-1 relative flex items-center justify-center bg-black overflow-hidden">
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

            {/* Controls & Timeline Wrapper */}
            <div className={cn(
                "bg-surface border-t border-border transition-all duration-300 z-50",
                isFullscreen ? "absolute bottom-0 left-0 right-0 bg-black/60 backdrop-blur-md border-t-0" : "relative",
                !showControls && isFullscreen && "translate-y-full opacity-0 pointer-events-none"
            )}>
                {/* Main Controls Row */}
                <div className="h-16 flex items-center gap-4 px-4">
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

                {/* Timeline Row */}
                <div className={cn(
                    "border-t border-border/50",
                    isFullscreen && "px-4 pb-4 border-t-0"
                )}>
                    <Timeline />
                </div>
            </div>

            {/* Action Selection Popover */}
            {showActionPopover && popoverPosition && (
                <div
                    className="fixed z-[100] bg-surface border border-border rounded-xl shadow-2xl p-4 w-72 animate-in fade-in zoom-in duration-200"
                    style={{
                        left: Math.min(popoverPosition.x, window.innerWidth - 290),
                        top: Math.min(popoverPosition.y, window.innerHeight - 280)
                    }}
                >
                    <h3 className="text-sm font-semibold mb-3 text-white">Select Action</h3>

                    {/* Feedback message */}
                    {actionFeedback && (
                        <div className={cn(
                            "mb-3 px-3 py-2 rounded-lg text-sm font-medium",
                            actionFeedback.includes('✓') ? "bg-green-500/20 text-green-400" :
                                actionFeedback.includes('✗') ? "bg-red-500/20 text-red-400" :
                                    "bg-blue-500/20 text-blue-400"
                        )}>
                            {actionFeedback}
                        </div>
                    )}

                    <div className="flex flex-col gap-2">
                        <button
                            onClick={() => confirmAction('blur')}
                            disabled={!!actionFeedback}
                            className={cn(
                                "flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-left transition-colors",
                                actionFeedback ? "opacity-50 cursor-not-allowed" : "hover:bg-surface-hover"
                            )}
                        >
                            <span className="w-2 h-2 rounded-full bg-red-500" />
                            Blur Region
                        </button>

                        <div className="flex flex-col gap-2 bg-background/50 rounded-lg p-2">
                            <input
                                type="text"
                                placeholder="Enter replacement text..."
                                value={replacementText}
                                onChange={(e) => setReplacementText(e.target.value)}
                                disabled={!!actionFeedback}
                                className="px-3 py-2 bg-background border border-border rounded-lg text-sm focus:border-primary outline-none w-full"
                            />
                            <button
                                onClick={() => confirmAction('replace')}
                                disabled={!replacementText || !!actionFeedback}
                                className={cn(
                                    "flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-left transition-colors",
                                    replacementText && !actionFeedback ? "hover:bg-surface-hover" : "opacity-50 cursor-not-allowed"
                                )}
                            >
                                <span className="w-2 h-2 rounded-full bg-blue-500" />
                                Replace with Text
                            </button>
                        </div>

                        <button
                            onClick={() => confirmAction('mute')}
                            disabled={!!actionFeedback}
                            className={cn(
                                "flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-left transition-colors",
                                actionFeedback ? "opacity-50 cursor-not-allowed" : "hover:bg-surface-hover"
                            )}
                        >
                            <span className="w-2 h-2 rounded-full bg-yellow-500" />
                            Mute Audio
                        </button>

                        <hr className="border-border my-1" />

                        <button
                            onClick={cancelAction}
                            disabled={!!actionFeedback}
                            className={cn(
                                "px-3 py-2 rounded-lg text-sm text-muted text-left transition-colors",
                                actionFeedback ? "opacity-50 cursor-not-allowed" : "hover:bg-surface-hover"
                            )}
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
