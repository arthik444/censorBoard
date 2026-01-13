"""
In-memory storage for hackathon simplicity.
Stores video metadata, detections, and manual actions.
"""
from typing import Dict, Optional, List
from datetime import datetime
from .models import (
    VideoMetadata,
    Detection,
    ManualAction,
    VideoResult,
    VideoStatus,
)


class InMemoryStorage:
    """Simple in-memory storage for video data"""
    
    def __init__(self):
        self._videos: Dict[str, VideoResult] = {}
        self._violations: Dict[str, List[dict]] = {}  # video_id -> violations
        self._user_actions: Dict[str, List[dict]] = {}  # video_id -> user actions
        self._remediation_plans: Dict[str, dict] = {}  # video_id -> remediation plan
    
    def save_video(self, metadata: VideoMetadata) -> None:
        """Save or update video metadata"""
        if metadata.video_id in self._videos:
            self._videos[metadata.video_id].metadata = metadata
        else:
            self._videos[metadata.video_id] = VideoResult(
                video_id=metadata.video_id,
                metadata=metadata,
                detections=[],
                manual_actions=[],
            )
    
    def set_violations(self, video_id: str, violations: List[dict]) -> bool:
        """Set violations for a video"""
        if video_id in self._videos:
            self._violations[video_id] = violations
            return True
        return False
    
    def get_violations(self, video_id: str) -> List[dict]:
        """Get violations for a video"""
        return self._violations.get(video_id, [])
    
    def add_user_action(self, video_id: str, action: dict) -> bool:
        """Add a user action to a video"""
        if video_id in self._videos:
            if video_id not in self._user_actions:
                self._user_actions[video_id] = []
            self._user_actions[video_id].append(action)
            return True
        return False
    
    def get_user_actions(self, video_id: str) -> List[dict]:
        """Get user actions for a video"""
        return self._user_actions.get(video_id, [])
    
    def get_all_actions(self, video_id: str) -> List[dict]:
        """Get all actions for a video (violations + user actions merged)"""
        violations = self._violations.get(video_id, [])
        user_actions = self._user_actions.get(video_id, [])
        return violations + user_actions
    
    def set_remediation_plan(self, video_id: str, plan: dict) -> bool:
        """Set the remediation plan for a video"""
        if video_id in self._videos:
            self._remediation_plans[video_id] = plan
            return True
        return False
    
    def get_remediation_plan(self, video_id: str) -> Optional[dict]:
        """Get the remediation plan for a video"""
        return self._remediation_plans.get(video_id)
    
    def get_video(self, video_id: str) -> Optional[VideoResult]:
        """Get video result by ID"""
        return self._videos.get(video_id)
    
    def video_exists(self, video_id: str) -> bool:
        """Check if video exists"""
        return video_id in self._videos
    
    def update_status(self, video_id: str, status: VideoStatus) -> bool:
        """Update video status"""
        if video_id in self._videos:
            self._videos[video_id].metadata.status = status
            return True
        return False
    
    def add_detections(self, video_id: str, detections: List[Detection]) -> bool:
        """Add detections to a video"""
        if video_id in self._videos:
            self._videos[video_id].detections.extend(detections)
            return True
        return False
    
    def clear_detections(self, video_id: str) -> bool:
        """Clear all detections for a video"""
        if video_id in self._videos:
            self._videos[video_id].detections = []
            return True
        return False
    
    def add_manual_actions(self, video_id: str, actions: List[ManualAction]) -> bool:
        """Add manual actions to a video"""
        if video_id in self._videos:
            self._videos[video_id].manual_actions.extend(actions)
            return True
        return False
    
    def clear_manual_actions(self, video_id: str) -> bool:
        """Clear all manual actions for a video"""
        if video_id in self._videos:
            self._videos[video_id].manual_actions = []
            return True
        return False
    
    def set_processed_video_path(self, video_id: str, path: str) -> bool:
        """Set the processed video path"""
        if video_id in self._videos:
            self._videos[video_id].processed_video_path = path
            return True
        return False
    
    def list_videos(self) -> List[VideoResult]:
        """List all videos"""
        return list(self._videos.values())
    
    def delete_video(self, video_id: str) -> bool:
        """Delete a video from storage"""
        if video_id in self._videos:
            del self._videos[video_id]
            return True
        return False


# Global storage instance
storage = InMemoryStorage()
