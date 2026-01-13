import { useStore } from '../store/useStore';
import { cn } from '../lib/utils';

export function Timeline() {
    const { duration, currentTime, setCurrentTime, violations, selectedViolationId, selectViolation } = useStore();

    if (duration === 0) {
        return (
            <div className="h-20 bg-surface border-t border-border flex items-center justify-center">
                <p className="text-sm text-muted">Upload a video to see the timeline</p>
            </div>
        );
    }

    const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const newTime = (x / rect.width) * duration;
        setCurrentTime(newTime);
    };

    return (
        <div className="h-20 bg-surface border-t border-border p-3">
            <div
                className="relative h-full bg-surface-hover rounded-lg cursor-pointer"
                onClick={handleClick}
            >
                {/* Time markers */}
                <div className="absolute inset-x-0 top-0 h-4 flex items-center px-2">
                    {Array.from({ length: Math.ceil(duration / 2) + 1 }, (_, i) => i * 2).map((sec) => (
                        <div
                            key={sec}
                            className="absolute text-[10px] text-muted"
                            style={{ left: `${(sec / duration) * 100}%`, transform: 'translateX(-50%)' }}
                        >
                            {Math.floor(sec / 60)}:{(sec % 60).toString().padStart(2, '0')}
                        </div>
                    ))}
                </div>

                {/* Violation markers */}
                <div className="absolute inset-x-0 top-5 bottom-2 px-2">
                    {violations.map((v) => {
                        const left = (v.time_range.start / duration) * 100;
                        const width = ((v.time_range.end - v.time_range.start) / duration) * 100;
                        const isSelected = v.id === selectedViolationId;

                        return (
                            <div
                                key={v.id}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    selectViolation(v.id);
                                    setCurrentTime(v.time_range.start);
                                }}
                                className={cn(
                                    "absolute h-6 rounded cursor-pointer transition-all",
                                    v.is_user_action
                                        ? "bg-success/60 hover:bg-success/80"
                                        : "bg-error/60 hover:bg-error/80",
                                    isSelected && "ring-2 ring-white"
                                )}
                                style={{ left: `${left}%`, width: `${Math.max(width, 0.5)}%`, top: '8px' }}
                                title={v.explanation}
                            />
                        );
                    })}
                </div>

                {/* Playhead */}
                <div
                    className="absolute top-0 bottom-0 w-0.5 bg-primary z-10"
                    style={{ left: `${(currentTime / duration) * 100}%` }}
                >
                    <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-primary rounded-full" />
                </div>
            </div>
        </div>
    );
}
