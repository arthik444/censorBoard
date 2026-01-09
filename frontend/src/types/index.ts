// Types for CensorBoard UI

export type ViolationType = 'substance' | 'brand_logo' | 'offensive_gesture' | 'profanity' | 'user_defined';
export type ActionType = 'blur' | 'replace' | 'mute';
export type EditorMode = 'auto' | 'manual';

export interface BoundingBox {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface TimeRange {
    start: number;
    end: number;
}

export interface Violation {
    id: string;
    type: ViolationType;
    time_range: TimeRange;
    recommended_action: ActionType;
    confidence: number;
    rough_bbox: BoundingBox | null;
    explanation: string;
    is_user_action?: boolean;
}

export interface VideoMetadata {
    video_id: string;
    filename: string;
    original_filename: string;
    duration: number;
    width: number;
    height: number;
    fps: number;
}

export interface RemediationPlan {
    video_duration: number;
    total_edits: number;
    edits: {
        id: string;
        time_range: TimeRange;
        action: ActionType;
        bbox: BoundingBox | null;
        priority: number;
        reason: string;
        source: 'auto' | 'user' | 'merged';
    }[];
    summary: string;
}
