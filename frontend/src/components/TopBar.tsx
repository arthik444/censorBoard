import { useRef, useCallback } from 'react';
import { Upload, Play, Zap, Hand, Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { useStore } from '../store/useStore';
import { api } from '../lib/api';

export function TopBar() {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const {
        mode,
        setMode,
        setVideoFile,
        setVideoUrl,
        setVideoId,
        setMetadata,
        setViolations,
        setIsUploading,
        setIsAnalyzing,
        isUploading,
        isAnalyzing,
        videoId,
    } = useStore();

    const handleFileSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsUploading(true);
        setVideoFile(file);
        setVideoUrl(URL.createObjectURL(file));

        try {
            const response = await api.uploadVideo(file);
            setVideoId(response.video_id);
            setMetadata(response.metadata);
        } catch (error) {
            console.error('Upload failed:', error);
        } finally {
            setIsUploading(false);
        }
    }, []);

    const handleAutoDetect = useCallback(async () => {
        if (!videoId) return;

        setIsAnalyzing(true);
        try {
            const response = await api.autoDetect(videoId);
            setViolations(response.violations || []);
        } catch (error) {
            console.error('Auto-detect failed:', error);
        } finally {
            setIsAnalyzing(false);
        }
    }, [videoId]);

    return (
        <header className="h-14 bg-surface border-b border-border flex items-center justify-between px-4">
            <div className="flex items-center gap-4">
                <h1 className="text-lg font-semibold text-white flex items-center gap-2">
                    <Play className="w-5 h-5 text-primary" />
                    CensorBoard
                </h1>

                <div className="h-6 w-px bg-border" />

                <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileSelect}
                    accept="video/mp4"
                    className="hidden"
                />

                <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    className={cn(
                        "flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                        "bg-primary hover:bg-primary-hover text-white",
                        "disabled:opacity-50 disabled:cursor-not-allowed"
                    )}
                >
                    {isUploading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                        <Upload className="w-4 h-4" />
                    )}
                    Upload Video
                </button>

                {videoId && (
                    <button
                        onClick={handleAutoDetect}
                        disabled={isAnalyzing}
                        className={cn(
                            "flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                            "bg-accent hover:bg-accent/80 text-white",
                            "disabled:opacity-50 disabled:cursor-not-allowed"
                        )}
                    >
                        {isAnalyzing ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <Zap className="w-4 h-4" />
                        )}
                        Auto Detect
                    </button>
                )}
            </div>

            <div className="flex items-center gap-1 bg-surface-hover rounded-lg p-1">
                <button
                    onClick={() => setMode('auto')}
                    className={cn(
                        "flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                        mode === 'auto'
                            ? "bg-primary text-white"
                            : "text-muted hover:text-white"
                    )}
                >
                    <Zap className="w-4 h-4" />
                    Auto Detect
                </button>
                <button
                    onClick={() => setMode('manual')}
                    className={cn(
                        "flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                        mode === 'manual'
                            ? "bg-primary text-white"
                            : "text-muted hover:text-white"
                    )}
                >
                    <Hand className="w-4 h-4" />
                    Manual Select
                </button>
            </div>
        </header>
    );
}
