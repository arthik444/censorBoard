import { Clock, AlertTriangle, Volume2, Eye, Trash2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { useStore } from '../store/useStore';
import type { Violation } from '../types';

const typeIcons: Record<string, React.ReactNode> = {
    substance: <AlertTriangle className="w-4 h-4 text-warning" />,
    brand_logo: <Eye className="w-4 h-4 text-primary" />,
    offensive_gesture: <AlertTriangle className="w-4 h-4 text-error" />,
    profanity: <Volume2 className="w-4 h-4 text-accent" />,
    user_defined: <Eye className="w-4 h-4 text-success" />,
};

const typeLabels: Record<string, string> = {
    substance: 'Substance',
    brand_logo: 'Brand/Logo',
    offensive_gesture: 'Gesture',
    profanity: 'Profanity',
    user_defined: 'User Action',
};

function formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function ViolationItem({ violation }: { violation: Violation }) {
    const { selectedViolationId, selectViolation, setCurrentTime, removeViolation } = useStore();
    const isSelected = selectedViolationId === violation.id;

    return (
        <div
            onClick={() => {
                selectViolation(violation.id);
                setCurrentTime(violation.time_range.start);
            }}
            className={cn(
                "p-3 rounded-lg cursor-pointer transition-all border",
                isSelected
                    ? "bg-primary/10 border-primary"
                    : "bg-surface-hover border-transparent hover:border-border-focus"
            )}
        >
            <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                    {typeIcons[violation.type] || typeIcons.user_defined}
                    <span className="text-sm font-medium text-white">
                        {typeLabels[violation.type] || 'Unknown'}
                    </span>
                </div>

                <button
                    onClick={(e) => {
                        e.stopPropagation();
                        removeViolation(violation.id);
                    }}
                    className="p-1 rounded hover:bg-error/20 text-muted hover:text-error transition-colors"
                >
                    <Trash2 className="w-3.5 h-3.5" />
                </button>
            </div>

            <div className="mt-2 flex items-center gap-2 text-xs text-muted">
                <Clock className="w-3 h-3" />
                <span>
                    {formatTime(violation.time_range.start)} - {formatTime(violation.time_range.end)}
                </span>
            </div>

            <div className="mt-1">
                <span className={cn(
                    "text-xs px-1.5 py-0.5 rounded",
                    violation.confidence >= 0.8 ? "bg-error/20 text-error" :
                        violation.confidence >= 0.5 ? "bg-warning/20 text-warning" :
                            "bg-muted/20 text-muted"
                )}>
                    {Math.round(violation.confidence * 100)}% confidence
                </span>
            </div>
        </div>
    );
}

export function LeftPanel() {
    const { violations, isAnalyzing } = useStore();

    return (
        <aside className="w-72 bg-surface border-r border-border flex flex-col">
            <div className="p-4 border-b border-border">
                <h2 className="text-sm font-semibold text-white">Detected Items</h2>
                <p className="text-xs text-muted mt-1">
                    {violations.length} violation{violations.length !== 1 ? 's' : ''} found
                </p>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {isAnalyzing ? (
                    <div className="flex items-center justify-center py-8">
                        <div className="text-center">
                            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
                            <p className="text-sm text-muted mt-2">Analyzing video...</p>
                        </div>
                    </div>
                ) : violations.length === 0 ? (
                    <div className="text-center py-8">
                        <AlertTriangle className="w-8 h-8 text-muted mx-auto mb-2" />
                        <p className="text-sm text-muted">No violations detected</p>
                        <p className="text-xs text-muted mt-1">Upload a video and run auto-detect</p>
                    </div>
                ) : (
                    violations.map((v) => (
                        <ViolationItem key={v.id} violation={v} />
                    ))
                )}
            </div>
        </aside>
    );
}
