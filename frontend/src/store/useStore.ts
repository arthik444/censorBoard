import { create } from 'zustand';
import type { Violation, VideoMetadata, RemediationPlan, EditorMode, ActionType, BoundingBox, TimeRange } from '../types';

interface EditorState {
    // Video state
    videoFile: File | null;
    videoUrl: string | null;
    videoId: string | null;
    metadata: VideoMetadata | null;
    currentTime: number;
    duration: number;
    isPlaying: boolean;

    // Editor mode
    mode: EditorMode;

    // Violations & actions
    violations: Violation[];
    selectedViolationId: string | null;

    // Manual drawing
    isDrawing: boolean;
    drawingBox: BoundingBox | null;

    // Remediation plan
    remediationPlan: RemediationPlan | null;

    // Loading states
    isUploading: boolean;
    isAnalyzing: boolean;
    isBuildingPlan: boolean;

    // Actions
    setVideoFile: (file: File) => void;
    setVideoUrl: (url: string) => void;
    setVideoId: (id: string) => void;
    setMetadata: (metadata: VideoMetadata) => void;
    setCurrentTime: (time: number) => void;
    setDuration: (duration: number) => void;
    setIsPlaying: (playing: boolean) => void;
    setMode: (mode: EditorMode) => void;
    setViolations: (violations: Violation[]) => void;
    addViolation: (violation: Violation) => void;
    selectViolation: (id: string | null) => void;
    updateViolationAction: (id: string, action: ActionType) => void;
    removeViolation: (id: string) => void;
    setIsDrawing: (drawing: boolean) => void;
    setDrawingBox: (box: BoundingBox | null) => void;
    setRemediationPlan: (plan: RemediationPlan | null) => void;
    setIsUploading: (uploading: boolean) => void;
    setIsAnalyzing: (analyzing: boolean) => void;
    setIsBuildingPlan: (building: boolean) => void;
    reset: () => void;
}

const initialState = {
    videoFile: null,
    videoUrl: null,
    videoId: null,
    metadata: null,
    currentTime: 0,
    duration: 0,
    isPlaying: false,
    mode: 'auto' as EditorMode,
    violations: [],
    selectedViolationId: null,
    isDrawing: false,
    drawingBox: null,
    remediationPlan: null,
    isUploading: false,
    isAnalyzing: false,
    isBuildingPlan: false,
};

export const useStore = create<EditorState>((set) => ({
    ...initialState,

    setVideoFile: (file) => set({ videoFile: file }),
    setVideoUrl: (url) => set({ videoUrl: url }),
    setVideoId: (id) => set({ videoId: id }),
    setMetadata: (metadata) => set({ metadata }),
    setCurrentTime: (time) => set({ currentTime: time }),
    setDuration: (duration) => set({ duration }),
    setIsPlaying: (playing) => set({ isPlaying: playing }),
    setMode: (mode) => set({ mode }),
    setViolations: (violations) => set({ violations }),
    addViolation: (violation) => set((state) => ({
        violations: [...state.violations, violation]
    })),
    selectViolation: (id) => set({ selectedViolationId: id }),
    updateViolationAction: (id, action) => set((state) => ({
        violations: state.violations.map(v =>
            v.id === id ? { ...v, recommended_action: action } : v
        )
    })),
    removeViolation: (id) => set((state) => ({
        violations: state.violations.filter(v => v.id !== id),
        selectedViolationId: state.selectedViolationId === id ? null : state.selectedViolationId
    })),
    setIsDrawing: (drawing) => set({ isDrawing: drawing }),
    setDrawingBox: (box) => set({ drawingBox: box }),
    setRemediationPlan: (plan) => set({ remediationPlan: plan }),
    setIsUploading: (uploading) => set({ isUploading: uploading }),
    setIsAnalyzing: (analyzing) => set({ isAnalyzing: analyzing }),
    setIsBuildingPlan: (building) => set({ isBuildingPlan: building }),
    reset: () => set(initialState),
}));
