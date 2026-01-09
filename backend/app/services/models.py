"""
Pydantic models for the CensorBoard API.
"""
from pydantic import BaseModel, Field, field_validator
from typing import Optional, List, Dict, Any
from enum import Enum
from datetime import datetime


class VideoStatus(str, Enum):
    """Video processing status"""
    UPLOADED = "uploaded"
    PROCESSING = "processing"
    ANALYZED = "analyzed"
    COMPLETED = "completed"
    FAILED = "failed"


class DetectionType(str, Enum):
    """Types of content that can be detected"""
    NUDITY = "nudity"
    VIOLENCE = "violence"
    PROFANITY = "profanity"
    DRUG_USE = "drug_use"
    HATE_SPEECH = "hate_speech"
    SENSITIVE_CONTENT = "sensitive_content"


class ViolationType(str, Enum):
    """Types of violations detected by Gemini"""
    SUBSTANCE = "substance"
    BRAND_LOGO = "brand_logo"
    OFFENSIVE_GESTURE = "offensive_gesture"
    PROFANITY = "profanity"


class RecommendedAction(str, Enum):
    """Recommended remediation actions from Gemini"""
    BLUR = "blur"
    REPLACE = "replace"
    MUTE = "mute"


class ActionType(str, Enum):
    """Types of remediation actions"""
    BLUR = "blur"
    MUTE = "mute"
    CUT = "cut"
    PIXELATE = "pixelate"
    BEEP = "beep"


class BoundingBox(BaseModel):
    """Bounding box in normalized coordinates (0-1)"""
    x: float = Field(..., ge=0, le=1)
    y: float = Field(..., ge=0, le=1)
    w: float = Field(..., ge=0, le=1)
    h: float = Field(..., ge=0, le=1)


class TimeRange(BaseModel):
    """Time range in seconds"""
    start: float = Field(..., ge=0)
    end: float = Field(..., ge=0)
    
    @field_validator('end')
    @classmethod
    def end_after_start(cls, v, info):
        if 'start' in info.data and v < info.data['start']:
            raise ValueError('end must be >= start')
        return v


class Violation(BaseModel):
    """A violation detected by Gemini AI"""
    id: str
    type: ViolationType
    time_range: TimeRange
    recommended_action: RecommendedAction
    confidence: float = Field(..., ge=0, le=1)
    rough_bbox: Optional[BoundingBox] = None
    explanation: str


class Detection(BaseModel):
    """A single detected issue in the video"""
    id: str
    type: DetectionType
    start_time: float  # seconds
    end_time: float  # seconds
    confidence: float  # 0.0 to 1.0
    description: str
    bounding_box: Optional[Dict[str, float]] = None  # x, y, width, height (normalized)


class ManualAction(BaseModel):
    """A manual remediation action"""
    detection_id: Optional[str] = None  # Link to detection, if any
    action_type: ActionType
    start_time: float
    end_time: float
    region: Optional[Dict[str, float]] = None  # For spatial actions like blur


class UserAction(BaseModel):
    """A user-defined remediation action"""
    id: str = ""
    time_range: TimeRange
    bbox: Optional[BoundingBox] = None
    action: RecommendedAction
    replacement_description: Optional[str] = None  # For "replace" action
    
    def model_post_init(self, __context) -> None:
        """Generate ID if not provided"""
        if not self.id:
            import uuid
            object.__setattr__(self, 'id', f"user_{uuid.uuid4().hex[:8]}")


class VideoMetadata(BaseModel):
    """Video file metadata"""
    video_id: str
    filename: str
    original_filename: str
    file_path: str
    duration: float  # seconds
    width: int
    height: int
    fps: float
    file_size: int  # bytes
    created_at: datetime
    status: VideoStatus = VideoStatus.UPLOADED


class VideoResult(BaseModel):
    """Complete results for a video"""
    video_id: str
    metadata: VideoMetadata
    detections: List[Detection] = []
    manual_actions: List[ManualAction] = []
    processed_video_path: Optional[str] = None


# Request/Response Models

class UploadResponse(BaseModel):
    """Response for video upload"""
    video_id: str
    message: str
    metadata: VideoMetadata


class AutoDetectRequest(BaseModel):
    """Request for auto-detection"""
    detection_types: Optional[List[DetectionType]] = None  # None = detect all


class AutoDetectResponse(BaseModel):
    """Response for auto-detection"""
    video_id: str
    status: str
    detections: List[Detection]


class ManualActionRequest(BaseModel):
    """Request for manual action"""
    actions: List[ManualAction]


class ManualActionResponse(BaseModel):
    """Response for manual action"""
    video_id: str
    status: str
    actions_applied: int
    manual_actions: List[ManualAction]


class ResultsResponse(BaseModel):
    """Response for getting results"""
    video_id: str
    status: VideoStatus
    metadata: VideoMetadata
    detections: List[Detection]
    manual_actions: List[ManualAction]
    processed_video_path: Optional[str] = None
