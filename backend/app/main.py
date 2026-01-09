"""
CensorBoard FastAPI Backend
===========================
Video compliance analysis and remediation API.
"""
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .services.models import (
    UploadResponse,
    AutoDetectRequest,
    AutoDetectResponse,
    ManualActionRequest,
    ManualActionResponse,
    ResultsResponse,
    VideoStatus,
    DetectionType,
)
from .services.storage import storage
from .services.video_utils import save_uploaded_video
from .services.gemini import gemini_service


# Initialize FastAPI app
app = FastAPI(
    title="CensorBoard API",
    description="Video compliance analysis and remediation API",
    version="1.0.0",
)

# Configure CORS for frontend access
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    """Health check endpoint"""
    return {"status": "ok", "service": "CensorBoard API", "version": "1.0.0"}


@app.post("/upload-video", response_model=UploadResponse)
async def upload_video(file: UploadFile = File(...)):
    """
    Upload a video file for processing.
    
    - Accepts MP4 files up to 20 seconds
    - Saves to ./uploads/{uuid}.mp4
    - Returns video_id and metadata
    """
    # Validate content type
    if file.content_type not in ["video/mp4", "video/mpeg4"]:
        raise HTTPException(
            status_code=400,
            detail="Only MP4 video files are accepted"
        )
    
    # Read file content
    content = await file.read()
    
    # Validate file size (100MB max for safety)
    max_size = 100 * 1024 * 1024  # 100MB
    if len(content) > max_size:
        raise HTTPException(
            status_code=400,
            detail="File size exceeds 100MB limit"
        )
    
    # Save and process video
    metadata, error = await save_uploaded_video(content, file.filename or "video.mp4")
    
    if error:
        raise HTTPException(status_code=400, detail=error)
    
    # Store in memory
    storage.save_video(metadata)
    
    return UploadResponse(
        video_id=metadata.video_id,
        message="Video uploaded successfully",
        metadata=metadata
    )


@app.post("/auto-detect/{video_id}")
async def auto_detect(video_id: str):
    """
    Run automatic content detection on a video.
    
    - Extracts keyframes and audio
    - Uses Gemini AI to detect violations
    - Returns list of violations with timestamps and bounding boxes
    """
    from .services.video_utils import extract_keyframes, extract_audio
    from .services.models import Violation
    
    # Check video exists
    video_result = storage.get_video(video_id)
    if not video_result:
        raise HTTPException(status_code=404, detail="Video not found")
    
    # Update status
    storage.update_status(video_id, VideoStatus.PROCESSING)
    
    try:
        # Extract frames at 2 fps
        frames = extract_keyframes(video_result.metadata.file_path, fps=2)
        
        # Extract audio
        try:
            audio_path = extract_audio(video_result.metadata.file_path)
        except Exception as e:
            print(f"Audio extraction failed (may have no audio): {e}")
            audio_path = None
        
        # Run Gemini analysis
        violations = await gemini_service.analyze_video(
            frames=frames,
            audio_path=audio_path,
            fps=2
        )
        
        # Store violations in storage (convert to dicts for storage)
        violations_data = [v.model_dump() for v in violations]
        storage.set_violations(video_id, violations_data)
        storage.update_status(video_id, VideoStatus.ANALYZED)
        
        return {
            "video_id": video_id,
            "status": "success",
            "violations": violations_data
        }
        
    except Exception as e:
        storage.update_status(video_id, VideoStatus.FAILED)
        raise HTTPException(
            status_code=500,
            detail=f"Detection failed: {str(e)}"
        )


@app.post("/manual-action/{video_id}")
async def manual_action(video_id: str, request: dict):
    """
    Add a manual remediation action to a video.
    
    Body:
    - time_range: {start: float, end: float}
    - bbox: {x, y, w, h} (normalized, optional)
    - action: "blur" | "replace" | "mute"
    - replacement_description: str (optional, for "replace" action)
    
    Returns merged list of auto-detected violations + user actions.
    """
    from .services.models import UserAction, TimeRange, BoundingBox, RecommendedAction
    import uuid
    
    # Check video exists
    video_result = storage.get_video(video_id)
    if not video_result:
        raise HTTPException(status_code=404, detail="Video not found")
    
    # Validate request
    if "time_range" not in request:
        raise HTTPException(status_code=400, detail="time_range is required")
    if "action" not in request:
        raise HTTPException(status_code=400, detail="action is required")
    
    # Parse time_range
    try:
        time_range = TimeRange(
            start=request["time_range"].get("start", 0),
            end=request["time_range"].get("end", 1)
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid time_range: {e}")
    
    # Validate time range against video duration
    if time_range.start < 0:
        raise HTTPException(status_code=400, detail="time_range.start cannot be negative")
    if time_range.end > video_result.metadata.duration:
        raise HTTPException(
            status_code=400,
            detail=f"time_range.end exceeds video duration ({video_result.metadata.duration}s)"
        )
    
    # Parse bbox if provided
    bbox = None
    if request.get("bbox"):
        try:
            bbox = BoundingBox(
                x=request["bbox"].get("x", 0),
                y=request["bbox"].get("y", 0),
                w=request["bbox"].get("w", 0.1),
                h=request["bbox"].get("h", 0.1)
            )
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Invalid bbox: {e}")
    
    # Validate action
    try:
        action = RecommendedAction(request["action"])
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid action. Must be one of: blur, replace, mute"
        )
    
    # Create user action
    user_action = {
        "id": f"user_{uuid.uuid4().hex[:8]}",
        "type": "user_defined",
        "time_range": {"start": time_range.start, "end": time_range.end},
        "recommended_action": action.value,
        "confidence": 1.0,  # User actions are 100% confident
        "rough_bbox": bbox.model_dump() if bbox else None,
        "explanation": request.get("replacement_description", "User-defined action"),
        "is_user_action": True
    }
    
    # Store user action
    storage.add_user_action(video_id, user_action)
    
    # Return merged list
    all_actions = storage.get_all_actions(video_id)
    
    return {
        "video_id": video_id,
        "status": "success",
        "action_added": user_action,
        "all_actions": all_actions
    }


@app.get("/results/{video_id}", response_model=ResultsResponse)
async def get_results(video_id: str):
    """
    Get complete results for a video.
    
    - Returns metadata, detections, and manual actions
    - Includes processing status
    """
    video_result = storage.get_video(video_id)
    if not video_result:
        raise HTTPException(status_code=404, detail="Video not found")
    
    return ResultsResponse(
        video_id=video_id,
        status=video_result.metadata.status,
        metadata=video_result.metadata,
        detections=video_result.detections,
        manual_actions=video_result.manual_actions,
        processed_video_path=video_result.processed_video_path
    )


@app.post("/results/{video_id}")
async def build_remediation_plan(video_id: str):
    """
    Build final remediation plan for a video.
    
    Combines:
    - Gemini auto-detected violations
    - User manual actions
    
    Uses Gemini to:
    - Resolve conflicts
    - Prioritize edits
    - Output final edit plan JSON
    """
    # Check video exists
    video_result = storage.get_video(video_id)
    if not video_result:
        raise HTTPException(status_code=404, detail="Video not found")
    
    # Get violations and user actions from storage
    violations = storage.get_violations(video_id)
    user_actions = storage.get_user_actions(video_id)
    
    try:
        # Build remediation plan using Gemini
        plan = await gemini_service.build_remediation_plan(
            violations=violations,
            user_actions=user_actions,
            video_duration=video_result.metadata.duration
        )
        
        # Store the plan
        storage.set_remediation_plan(video_id, plan)
        storage.update_status(video_id, VideoStatus.COMPLETED)
        
        return {
            "video_id": video_id,
            "status": "success",
            "remediation_plan": plan
        }
        
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to build remediation plan: {str(e)}"
        )


# Error handlers
@app.exception_handler(Exception)
async def global_exception_handler(request, exc):
    """Global exception handler for unhandled errors"""
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected error occurred", "error": str(exc)}
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
