"""
Video utility functions for handling uploads and extracting metadata.
"""
import os
import uuid
import subprocess
import json
import tempfile
from typing import Tuple, Optional, List
from datetime import datetime
from pathlib import Path

import cv2
from PIL import Image
import numpy as np

from .models import VideoMetadata, VideoStatus


# Max video duration in seconds
MAX_VIDEO_DURATION = 20.0

# Upload directory
UPLOAD_DIR = Path("./uploads")


def ensure_upload_dir() -> Path:
    """Ensure the upload directory exists"""
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    return UPLOAD_DIR


def generate_video_id() -> str:
    """Generate a unique video ID"""
    return str(uuid.uuid4())


def get_video_metadata_ffprobe(file_path: str) -> dict:
    """
    Extract video metadata using ffprobe.
    Returns dict with duration, width, height, fps.
    """
    try:
        cmd = [
            "ffprobe",
            "-v", "quiet",
            "-print_format", "json",
            "-show_format",
            "-show_streams",
            file_path
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        
        if result.returncode != 0:
            raise ValueError(f"ffprobe failed: {result.stderr}")
        
        data = json.loads(result.stdout)
        
        # Find video stream
        video_stream = None
        for stream in data.get("streams", []):
            if stream.get("codec_type") == "video":
                video_stream = stream
                break
        
        if not video_stream:
            raise ValueError("No video stream found")
        
        # Extract FPS (can be in format "30/1" or "29.97")
        fps_str = video_stream.get("r_frame_rate", "30/1")
        if "/" in fps_str:
            num, den = map(float, fps_str.split("/"))
            fps = num / den if den != 0 else 30.0
        else:
            fps = float(fps_str)
        
        return {
            "duration": float(data.get("format", {}).get("duration", 0)),
            "width": int(video_stream.get("width", 0)),
            "height": int(video_stream.get("height", 0)),
            "fps": fps,
        }
    except subprocess.TimeoutExpired:
        raise ValueError("ffprobe timed out")
    except json.JSONDecodeError:
        raise ValueError("Failed to parse ffprobe output")


async def save_uploaded_video(
    file_content: bytes,
    original_filename: str
) -> Tuple[VideoMetadata, Optional[str]]:
    """
    Save uploaded video file and extract metadata.
    
    Returns:
        Tuple of (VideoMetadata, error_message)
        If error_message is not None, the upload failed.
    """
    ensure_upload_dir()
    
    # Generate unique ID and filename
    video_id = generate_video_id()
    file_extension = Path(original_filename).suffix.lower()
    
    # Validate extension
    if file_extension != ".mp4":
        return None, "Only MP4 files are accepted"
    
    new_filename = f"{video_id}.mp4"
    file_path = UPLOAD_DIR / new_filename
    
    # Save file
    try:
        with open(file_path, "wb") as f:
            f.write(file_content)
    except IOError as e:
        return None, f"Failed to save file: {str(e)}"
    
    # Extract metadata
    try:
        probe_data = get_video_metadata_ffprobe(str(file_path))
    except ValueError as e:
        # Clean up on failure
        file_path.unlink(missing_ok=True)
        return None, f"Failed to read video metadata: {str(e)}"
    
    # Validate duration
    if probe_data["duration"] > MAX_VIDEO_DURATION:
        file_path.unlink(missing_ok=True)
        return None, f"Video exceeds maximum duration of {MAX_VIDEO_DURATION} seconds"
    
    # Create metadata object
    metadata = VideoMetadata(
        video_id=video_id,
        filename=new_filename,
        original_filename=original_filename,
        file_path=str(file_path),
        duration=probe_data["duration"],
        width=probe_data["width"],
        height=probe_data["height"],
        fps=probe_data["fps"],
        file_size=len(file_content),
        created_at=datetime.utcnow(),
        status=VideoStatus.UPLOADED,
    )
    
    return metadata, None


def extract_keyframes(video_path: str, fps: int = 2) -> List[Image.Image]:
    """
    Extract keyframes from video at specified FPS using OpenCV.
    
    Args:
        video_path: Path to the video file
        fps: Frames per second to extract (default: 2)
    
    Returns:
        List of PIL Image objects
    """
    frames: List[Image.Image] = []
    
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise ValueError(f"Failed to open video: {video_path}")
    
    try:
        video_fps = cap.get(cv2.CAP_PROP_FPS)
        if video_fps <= 0:
            video_fps = 30.0  # Fallback
        
        # Calculate frame interval
        frame_interval = int(video_fps / fps)
        if frame_interval < 1:
            frame_interval = 1
        
        frame_count = 0
        while True:
            ret, frame = cap.read()
            if not ret:
                break
            
            # Extract frame at specified interval
            if frame_count % frame_interval == 0:
                # Convert BGR (OpenCV) to RGB (PIL)
                rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                pil_image = Image.fromarray(rgb_frame)
                frames.append(pil_image)
            
            frame_count += 1
    finally:
        cap.release()
    
    return frames


def extract_audio(video_path: str) -> str:
    """
    Extract audio from video as WAV file using ffmpeg.
    
    Args:
        video_path: Path to the video file
    
    Returns:
        Path to the extracted WAV audio file
    """
    # Create output path in same directory as video
    video_dir = Path(video_path).parent
    video_stem = Path(video_path).stem
    audio_path = video_dir / f"{video_stem}_audio.wav"
    
    # Use ffmpeg to extract audio
    cmd = [
        "ffmpeg",
        "-i", video_path,
        "-vn",  # No video
        "-acodec", "pcm_s16le",  # PCM signed 16-bit little-endian
        "-ar", "16000",  # 16kHz sample rate (good for speech)
        "-ac", "1",  # Mono
        "-y",  # Overwrite output file
        str(audio_path)
    ]
    
    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=60
        )
        
        if result.returncode != 0:
            raise ValueError(f"ffmpeg audio extraction failed: {result.stderr}")
        
        if not audio_path.exists():
            raise ValueError("Audio extraction produced no output file")
        
        return str(audio_path)
    
    except subprocess.TimeoutExpired:
        raise ValueError("Audio extraction timed out")


def delete_video_file(file_path: str) -> bool:
    """Delete a video file from disk"""
    try:
        Path(file_path).unlink(missing_ok=True)
        return True
    except IOError:
        return False
