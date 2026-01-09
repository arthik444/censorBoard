"""
Gemini AI service for video content analysis.
Handles auto-detection of sensitive content using Gemini 2.0 Flash vision capabilities.
"""
import os
import io
import json
import uuid
import base64
import asyncio
from typing import List, Optional
from PIL import Image

import google.generativeai as genai
from pydantic import ValidationError

from .models import (
    Violation,
    ViolationType,
    RecommendedAction,
    TimeRange,
    BoundingBox,
    Detection,
    DetectionType,
)


# System prompt for Gemini video analysis
ANALYSIS_PROMPT = """You are a video content compliance analyzer. Analyze the provided video frames and audio transcript to detect policy violations.

Detect the following types of violations:
1. **substance** - Drugs, alcohol, tobacco, vaping devices, or drug paraphernalia
2. **brand_logo** - Visible brand logos, trademarks, or product placements that may require licensing
3. **offensive_gesture** - Rude, obscene, or offensive hand gestures
4. **profanity** - Spoken profanity or offensive language (from the transcript)

For each violation found, provide:
- **id**: A unique identifier (use format "v1", "v2", etc.)
- **type**: One of "substance", "brand_logo", "offensive_gesture", "profanity"
- **time_range**: Object with "start" and "end" in seconds (estimate based on frame position)
- **recommended_action**: One of "blur" (for visual), "replace" (for logos), "mute" (for audio)
- **confidence**: Float between 0.0 and 1.0
- **rough_bbox**: For visual violations, provide {"x", "y", "w", "h"} in normalized coordinates (0-1). Null for audio.
- **explanation**: Brief description of what was detected

IMPORTANT: 
- Respond with ONLY valid JSON, no markdown or explanation
- If no violations found, return {"violations": []}
- Frame numbers can be used to estimate time (frames are extracted at {fps} fps)

JSON Schema:
{{
  "violations": [
    {{
      "id": "string",
      "type": "substance" | "brand_logo" | "offensive_gesture" | "profanity",
      "time_range": {{"start": number, "end": number}},
      "recommended_action": "blur" | "replace" | "mute",
      "confidence": number,
      "rough_bbox": {{"x": number, "y": number, "w": number, "h": number}} | null,
      "explanation": "string"
    }}
  ]
}}
"""


class GeminiService:
    """Service for analyzing video content using Gemini AI"""
    
    MAX_RETRIES = 3
    RETRY_DELAY = 1.0  # seconds
    
    def __init__(self):
        self.api_key = os.getenv("GEMINI_API_KEY", "")
        self._initialized = False
        self._model = None
        
        if self.api_key:
            try:
                genai.configure(api_key=self.api_key)
                self._model = genai.GenerativeModel("gemini-2.0-flash")
                self._initialized = True
            except Exception as e:
                print(f"Failed to initialize Gemini: {e}")
    
    @property
    def is_configured(self) -> bool:
        """Check if Gemini is properly configured"""
        return self._initialized
    
    def _pil_to_gemini_image(self, pil_image: Image.Image) -> dict:
        """Convert PIL Image to Gemini-compatible format"""
        buffer = io.BytesIO()
        pil_image.save(buffer, format="JPEG", quality=85)
        buffer.seek(0)
        return {
            "mime_type": "image/jpeg",
            "data": base64.b64encode(buffer.read()).decode("utf-8")
        }
    
    def _parse_transcript(self, audio_path: Optional[str]) -> str:
        """
        Parse audio transcript. 
        For now returns placeholder - would integrate with speech-to-text.
        """
        if not audio_path:
            return "[No audio transcript available]"
        
        # In production, integrate with Google Speech-to-Text or Whisper
        # For hackathon, return placeholder
        return "[Audio transcript would be extracted here using speech-to-text]"
    
    def _validate_violations(self, raw_violations: List[dict]) -> List[Violation]:
        """Validate and parse violations using Pydantic models"""
        validated = []
        
        for i, v in enumerate(raw_violations):
            try:
                # Ensure ID exists
                if "id" not in v or not v["id"]:
                    v["id"] = f"v{i+1}"
                
                # Parse time_range
                time_range = TimeRange(
                    start=v.get("time_range", {}).get("start", 0),
                    end=v.get("time_range", {}).get("end", 1)
                )
                
                # Parse bounding box if present
                bbox = None
                if v.get("rough_bbox"):
                    try:
                        bbox = BoundingBox(
                            x=v["rough_bbox"].get("x", 0),
                            y=v["rough_bbox"].get("y", 0),
                            w=v["rough_bbox"].get("w", 0.1),
                            h=v["rough_bbox"].get("h", 0.1)
                        )
                    except ValidationError:
                        bbox = None
                
                # Create violation object
                violation = Violation(
                    id=v["id"],
                    type=ViolationType(v["type"]),
                    time_range=time_range,
                    recommended_action=RecommendedAction(v["recommended_action"]),
                    confidence=min(1.0, max(0.0, float(v.get("confidence", 0.5)))),
                    rough_bbox=bbox,
                    explanation=v.get("explanation", "No explanation provided")
                )
                validated.append(violation)
                
            except (ValidationError, ValueError, KeyError) as e:
                print(f"Skipping invalid violation {i}: {e}")
                continue
        
        return validated
    
    def _extract_json(self, text: str) -> dict:
        """Extract JSON from Gemini response, handling markdown code blocks"""
        text = text.strip()
        
        # Remove markdown code blocks if present
        if text.startswith("```"):
            lines = text.split("\n")
            # Remove first line (```json) and last line (```)
            if lines[-1].strip() == "```":
                lines = lines[1:-1]
            else:
                lines = lines[1:]
            text = "\n".join(lines)
        
        return json.loads(text)
    
    async def analyze_video(
        self,
        frames: List[Image.Image],
        audio_path: Optional[str] = None,
        fps: int = 2
    ) -> List[Violation]:
        """
        Analyze video frames and audio for policy violations.
        
        Args:
            frames: List of PIL Image objects (keyframes)
            audio_path: Path to the extracted audio WAV file
            fps: Frames per second the keyframes were extracted at
        
        Returns:
            List of Violation objects
        """
        if not self._initialized:
            raise RuntimeError("Gemini service not initialized. Set GEMINI_API_KEY.")
        
        if not frames:
            return []
        
        # Prepare transcript
        transcript = self._parse_transcript(audio_path)
        
        # Build prompt
        prompt = ANALYSIS_PROMPT.format(fps=fps)
        prompt += f"\n\nAudio Transcript:\n{transcript}"
        prompt += f"\n\nTotal frames provided: {len(frames)} (extracted at {fps} fps)"
        
        # Convert frames to Gemini format
        content_parts = [prompt]
        for i, frame in enumerate(frames):
            # Add frame with timestamp info
            frame_time = i / fps
            content_parts.append(f"\n[Frame {i+1}, Time: {frame_time:.1f}s]")
            content_parts.append(self._pil_to_gemini_image(frame))
        
        # Retry logic
        last_error = None
        for attempt in range(self.MAX_RETRIES):
            try:
                response = await asyncio.to_thread(
                    self._model.generate_content,
                    content_parts,
                    generation_config=genai.types.GenerationConfig(
                        temperature=0.1,  # Low temperature for consistent output
                        max_output_tokens=2048,
                    )
                )
                
                # Parse JSON response
                response_text = response.text
                data = self._extract_json(response_text)
                
                # Validate and return violations
                raw_violations = data.get("violations", [])
                return self._validate_violations(raw_violations)
                
            except json.JSONDecodeError as e:
                last_error = f"JSON parsing error: {e}"
                print(f"Attempt {attempt + 1}: {last_error}")
                
            except ValidationError as e:
                last_error = f"Validation error: {e}"
                print(f"Attempt {attempt + 1}: {last_error}")
                
            except Exception as e:
                last_error = f"Gemini API error: {e}"
                print(f"Attempt {attempt + 1}: {last_error}")
            
            # Wait before retry
            if attempt < self.MAX_RETRIES - 1:
                await asyncio.sleep(self.RETRY_DELAY * (attempt + 1))
        
        # All retries failed
        raise RuntimeError(f"Analysis failed after {self.MAX_RETRIES} attempts: {last_error}")
    
    async def analyze_video_legacy(
        self,
        video_path: str,
        duration: float,
        detection_types: Optional[List[DetectionType]] = None
    ) -> List[Detection]:
        """
        Legacy analyze function for backward compatibility.
        Returns Detection objects instead of Violation objects.
        """
        # Import here to avoid circular imports
        from .video_utils import extract_keyframes, extract_audio
        
        try:
            # Extract frames and audio
            frames = extract_keyframes(video_path, fps=2)
            audio_path = extract_audio(video_path)
            
            # Run analysis
            violations = await self.analyze_video(frames, audio_path, fps=2)
            
            # Convert violations to detections
            detections = []
            type_mapping = {
                ViolationType.SUBSTANCE: DetectionType.DRUG_USE,
                ViolationType.BRAND_LOGO: DetectionType.SENSITIVE_CONTENT,
                ViolationType.OFFENSIVE_GESTURE: DetectionType.VIOLENCE,
                ViolationType.PROFANITY: DetectionType.PROFANITY,
            }
            
            for v in violations:
                bbox = None
                if v.rough_bbox:
                    bbox = {
                        "x": v.rough_bbox.x,
                        "y": v.rough_bbox.y,
                        "width": v.rough_bbox.w,
                        "height": v.rough_bbox.h
                    }
                
                detections.append(Detection(
                    id=v.id,
                    type=type_mapping.get(v.type, DetectionType.SENSITIVE_CONTENT),
                    start_time=v.time_range.start,
                    end_time=v.time_range.end,
                    confidence=v.confidence,
                    description=v.explanation,
                    bounding_box=bbox
                ))
            
            return detections
            
        except Exception as e:
            print(f"Analysis error: {e}")
            # Return empty list on error for graceful degradation
            return []
    
    async def build_remediation_plan(
        self,
        violations: List[dict],
        user_actions: List[dict],
        video_duration: float
    ) -> dict:
        """
        Build a final remediation plan by combining violations and user actions.
        Uses Gemini to resolve conflicts and prioritize edits.
        
        Args:
            violations: List of auto-detected violations
            user_actions: List of user-defined actions
            video_duration: Total video duration in seconds
        
        Returns:
            Final edit plan with resolved conflicts
        """
        if not self._initialized:
            raise RuntimeError("Gemini service not initialized. Set GEMINI_API_KEY.")
        
        # If no actions at all, return empty plan
        if not violations and not user_actions:
            return {
                "video_duration": video_duration,
                "total_edits": 0,
                "edits": [],
                "summary": "No edits required"
            }
        
        # Build prompt for Gemini
        prompt = f"""You are a video editing planner. Given a list of auto-detected violations and user-defined actions, create a final edit plan.

VIDEO DURATION: {video_duration} seconds

AUTO-DETECTED VIOLATIONS:
{json.dumps(violations, indent=2)}

USER-DEFINED ACTIONS:
{json.dumps(user_actions, indent=2)}

RULES:
1. User actions ALWAYS take priority over auto-detected violations
2. If a user action overlaps with a violation, use the user's action
3. Merge adjacent/overlapping edits of the same type into single edits
4. Sort edits by start time
5. For each edit, specify: id, time_range, action (blur/replace/mute), bbox (if applicable), priority (1=highest), reason

OUTPUT ONLY VALID JSON:
{{
  "video_duration": {video_duration},
  "total_edits": number,
  "edits": [
    {{
      "id": "edit_1",
      "time_range": {{"start": number, "end": number}},
      "action": "blur" | "replace" | "mute",
      "bbox": {{"x": number, "y": number, "w": number, "h": number}} | null,
      "priority": number,
      "reason": "string",
      "source": "auto" | "user" | "merged"
    }}
  ],
  "summary": "Brief description of the edit plan"
}}
"""
        
        # Retry logic
        last_error = None
        for attempt in range(self.MAX_RETRIES):
            try:
                response = await asyncio.to_thread(
                    self._model.generate_content,
                    prompt,
                    generation_config=genai.types.GenerationConfig(
                        temperature=0.1,
                        max_output_tokens=2048,
                    )
                )
                
                # Parse JSON response
                response_text = response.text
                data = self._extract_json(response_text)
                
                return data
                
            except json.JSONDecodeError as e:
                last_error = f"JSON parsing error: {e}"
                print(f"Attempt {attempt + 1}: {last_error}")
                
            except Exception as e:
                last_error = f"Gemini API error: {e}"
                print(f"Attempt {attempt + 1}: {last_error}")
            
            # Wait before retry
            if attempt < self.MAX_RETRIES - 1:
                await asyncio.sleep(self.RETRY_DELAY * (attempt + 1))
        
        # All retries failed - return simple merged plan
        print(f"Remediation plan failed after {self.MAX_RETRIES} attempts: {last_error}")
        
        # Fallback: simple merge without Gemini
        all_edits = []
        for i, v in enumerate(violations):
            all_edits.append({
                "id": f"edit_{i+1}",
                "time_range": v.get("time_range", {"start": 0, "end": 1}),
                "action": v.get("recommended_action", "blur"),
                "bbox": v.get("rough_bbox"),
                "priority": 2,
                "reason": v.get("explanation", "Auto-detected"),
                "source": "auto"
            })
        
        for i, a in enumerate(user_actions):
            all_edits.append({
                "id": f"user_edit_{i+1}",
                "time_range": a.get("time_range", {"start": 0, "end": 1}),
                "action": a.get("recommended_action", "blur"),
                "bbox": a.get("rough_bbox"),
                "priority": 1,  # User actions have higher priority
                "reason": a.get("explanation", "User-defined"),
                "source": "user"
            })
        
        # Sort by start time
        all_edits.sort(key=lambda x: x["time_range"]["start"])
        
        return {
            "video_duration": video_duration,
            "total_edits": len(all_edits),
            "edits": all_edits,
            "summary": f"Combined {len(violations)} auto-detected and {len(user_actions)} user actions (fallback mode)"
        }


# Global service instance
gemini_service = GeminiService()
