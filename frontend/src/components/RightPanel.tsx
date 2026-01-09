import { AlertTriangle, Sparkles, FileCheck, Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { useStore } from '../store/useStore';
import { api } from '../lib/api';
import type { ActionType } from '../types';

const actionOptions: { value: ActionType; label: string; description: string }[] = [
    { value: 'blur', label: 'Blur', description: 'Apply gaussian blur to the region' },
    { value: 'replace', label: 'Replace', description: 'Replace with generated content' },
    { value: 'mute', label: 'Mute', description: 'Silence the audio segment' },
];

export function RightPanel() {
    const {
        violations,
        selectedViolationId,
        updateViolationAction,
        videoId,
        remediationPlan,
        setRemediationPlan,
        isBuildingPlan,
        setIsBuildingPlan,
    } = useStore();

    const selectedViolation = violations.find((v) => v.id === selectedViolationId);

    const handleBuildPlan = async () => {
        if (!videoId) return;

        setIsBuildingPlan(true);
        try {
            const response = await api.buildRemediationPlan(videoId);
            setRemediationPlan(response.remediation_plan);
        } catch (error) {
            console.error('Failed to build plan:', error);
        } finally {
            setIsBuildingPlan(false);
        }
    };

    return (
        <aside className="w-80 bg-surface border-l border-border flex flex-col">
            {/* Header */}
            <div className="p-4 border-b border-border">
                <h2 className="text-sm font-semibold text-white">Details</h2>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-4">
                {selectedViolation ? (
                    <div className="space-y-4">
                        {/* Type badge */}
                        <div className="flex items-center gap-2">
                            <AlertTriangle className="w-5 h-5 text-warning" />
                            <span className="text-lg font-medium text-white capitalize">
                                {selectedViolation.type.replace('_', ' ')}
                            </span>
                        </div>

                        {/* Time range */}
                        <div className="bg-surface-hover rounded-lg p-3">
                            <p className="text-xs text-muted mb-1">Time Range</p>
                            <p className="text-sm text-white font-mono">
                                {selectedViolation.time_range.start.toFixed(1)}s - {selectedViolation.time_range.end.toFixed(1)}s
                            </p>
                        </div>

                        {/* Confidence */}
                        <div className="bg-surface-hover rounded-lg p-3">
                            <p className="text-xs text-muted mb-1">Confidence</p>
                            <div className="flex items-center gap-2">
                                <div className="flex-1 h-2 bg-border rounded-full overflow-hidden">
                                    <div
                                        className={cn(
                                            "h-full rounded-full",
                                            selectedViolation.confidence >= 0.8 ? "bg-error" :
                                                selectedViolation.confidence >= 0.5 ? "bg-warning" : "bg-muted"
                                        )}
                                        style={{ width: `${selectedViolation.confidence * 100}%` }}
                                    />
                                </div>
                                <span className="text-sm text-white font-medium">
                                    {Math.round(selectedViolation.confidence * 100)}%
                                </span>
                            </div>
                        </div>

                        {/* Gemini Explanation */}
                        <div className="bg-surface-hover rounded-lg p-3">
                            <div className="flex items-center gap-2 mb-2">
                                <Sparkles className="w-4 h-4 text-accent" />
                                <p className="text-xs text-muted">AI Explanation</p>
                            </div>
                            <p className="text-sm text-white leading-relaxed">
                                {selectedViolation.explanation}
                            </p>
                        </div>

                        {/* Bounding Box */}
                        {selectedViolation.rough_bbox && (
                            <div className="bg-surface-hover rounded-lg p-3">
                                <p className="text-xs text-muted mb-1">Bounding Box</p>
                                <div className="grid grid-cols-4 gap-2 text-xs font-mono">
                                    <div>
                                        <span className="text-muted">X:</span>{' '}
                                        <span className="text-white">{(selectedViolation.rough_bbox.x * 100).toFixed(0)}%</span>
                                    </div>
                                    <div>
                                        <span className="text-muted">Y:</span>{' '}
                                        <span className="text-white">{(selectedViolation.rough_bbox.y * 100).toFixed(0)}%</span>
                                    </div>
                                    <div>
                                        <span className="text-muted">W:</span>{' '}
                                        <span className="text-white">{(selectedViolation.rough_bbox.w * 100).toFixed(0)}%</span>
                                    </div>
                                    <div>
                                        <span className="text-muted">H:</span>{' '}
                                        <span className="text-white">{(selectedViolation.rough_bbox.h * 100).toFixed(0)}%</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Action Selector */}
                        <div>
                            <p className="text-xs text-muted mb-2">Recommended Action</p>
                            <div className="space-y-2">
                                {actionOptions.map((option) => (
                                    <button
                                        key={option.value}
                                        onClick={() => updateViolationAction(selectedViolation.id, option.value)}
                                        className={cn(
                                            "w-full text-left p-3 rounded-lg border transition-all",
                                            selectedViolation.recommended_action === option.value
                                                ? "border-primary bg-primary/10"
                                                : "border-border hover:border-border-focus bg-surface-hover"
                                        )}
                                    >
                                        <p className="text-sm font-medium text-white">{option.label}</p>
                                        <p className="text-xs text-muted">{option.description}</p>
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="h-full flex items-center justify-center">
                        <div className="text-center">
                            <AlertTriangle className="w-8 h-8 text-muted mx-auto mb-2" />
                            <p className="text-sm text-muted">Select a violation to see details</p>
                        </div>
                    </div>
                )}
            </div>

            {/* Build Plan Button */}
            <div className="p-4 border-t border-border">
                <button
                    onClick={handleBuildPlan}
                    disabled={!videoId || violations.length === 0 || isBuildingPlan}
                    className={cn(
                        "w-full flex items-center justify-center gap-2 py-2.5 rounded-lg font-medium transition-colors",
                        "bg-success hover:bg-success/90 text-white",
                        "disabled:opacity-50 disabled:cursor-not-allowed"
                    )}
                >
                    {isBuildingPlan ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                        <FileCheck className="w-4 h-4" />
                    )}
                    Build Remediation Plan
                </button>

                {remediationPlan && (
                    <div className="mt-3 p-3 bg-surface-hover rounded-lg">
                        <p className="text-xs text-muted mb-1">Plan Ready</p>
                        <p className="text-sm text-white">{remediationPlan.summary}</p>
                        <p className="text-xs text-success mt-1">{remediationPlan.total_edits} edits</p>
                    </div>
                )}
            </div>
        </aside>
    );
}
