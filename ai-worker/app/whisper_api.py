from __future__ import annotations

from typing import Any

import os
import requests
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from faster_whisper import WhisperModel

from .common import resolve_upload_path

app = FastAPI(title="MeetingOS Whisper API (MVP)")

# Load model (can be global for simple MVP, but beware of memory)
# We will load a 'small' model which is a good balance between accuracy for Vietnamese and CPU performance.
try:
    model = WhisperModel("vinai/PhoWhisper-base", device="cpu", compute_type="int8")
except Exception as e:
    print("Failed to load whisper model:", e)
    model = None


class VadRequest(BaseModel):
    storageKey: str = Field(..., description="Tên file audio trong /app/uploads")


class SttRequest(BaseModel):
    storageKey: str
    diarization: list[dict[str, Any]] = Field(default_factory=list)


class PostProcessRequest(BaseModel):
    transcript: list[dict[str, Any]] = Field(default_factory=list)


@app.post("/vad")
def vad(req: VadRequest):
    path = resolve_upload_path(req.storageKey)
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"Không tìm thấy file: {path.name}")

    # MVP: trả về VAD segments giả lập
    # Sau này có thể thay bằng silero-vad / webrtcvad
    return {"segments": [{"startSeconds": 0.0, "endSeconds": 120.0}]}


@app.post("/stt")
def stt(req: SttRequest):
    path = resolve_upload_path(req.storageKey)
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"Không tìm thấy file: {path.name}")

    if not model:
        raise HTTPException(status_code=500, detail="Whisper model not loaded")

    segments_data = []
    try:
        segments, info = model.transcribe(str(path), language="vi", vad_filter=True)
        for i, segment in enumerate(segments):
            # Assign fake speaker for now if no diarization
            speaker = "SPEAKER_00"
            if req.diarization:
                # Find matching speaker
                for d in req.diarization:
                    if d.get("startSeconds", 0) <= segment.start <= d.get("endSeconds", 999):
                        speaker = d.get("speakerLabel", "SPEAKER_00")
                        break

            segments_data.append({
                "speakerLabel": speaker,
                "startSeconds": segment.start,
                "endSeconds": segment.end,
                "text": segment.text.strip(),
                "confidence": 1.0 # faster-whisper doesn't give confidence directly per segment in this simple API
            })
    except Exception as e:
        print("Transcription error:", e)
        raise HTTPException(status_code=500, detail=str(e))

    duration = segments_data[-1]["endSeconds"] if segments_data else 0

    return {"segments": segments_data, "durationSeconds": duration, "wer": None}


@app.post("/postprocess")
def postprocess(req: PostProcessRequest):
    # Dùng Ollama để tóm tắt thật
    text = " ".join([s.get("text", "") for s in req.transcript])
    if not text.strip():
        return {"summary": "", "decisions": [], "actionItems": []}
        
    try:
        # Prompt cho Ollama
        prompt = f"""Dưới đây là nội dung cuộc họp:
{text}
Hãy tóm tắt ngắn gọn cuộc họp này, sau đó liệt kê các quyết định và các nhiệm vụ (ai làm gì).
Định dạng JSON: {{"summary": "...", "decisions": ["..."], "actionItems": [{{"task": "...", "assignee": "..."}}]}}"""
        
        # Gọi Ollama container
        ollama_url = os.environ.get("OLLAMA_API_URL", "http://ollama:11434")
        res = requests.post(f"{ollama_url}/api/generate", json={
            "model": os.environ.get("OLLAMA_MODEL", "qwen2.5:0.5b"),
            "prompt": prompt,
            "stream": False,
            "format": "json"
        }, timeout=120)
        
        if res.ok:
            data = res.json().get("response", "{}")
            import json
            parsed = json.loads(data)
            return {
                "summary": parsed.get("summary", ""),
                "decisions": parsed.get("decisions", []),
                "actionItems": parsed.get("actionItems", [])
            }
    except Exception as e:
        print("Ollama error:", e)

    # Fallback if ollama fails or not running
    summary = "Không thể tạo tóm tắt tự động."
    return {"summary": summary, "decisions": [], "actionItems": []}

