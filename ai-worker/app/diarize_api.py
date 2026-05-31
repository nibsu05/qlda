from __future__ import annotations

from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from .common import resolve_upload_path

app = FastAPI(title="MeetingOS Diarization API (MVP)")


class DiarizeRequest(BaseModel):
    storageKey: str
    vadSegments: list[dict[str, Any]] = Field(default_factory=list)


@app.post("/diarize")
def diarize(req: DiarizeRequest):
    path = resolve_upload_path(req.storageKey)
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"Không tìm thấy file: {path.name}")

    # MVP: diarization giả lập (pyannote thật sẽ trả về timeline segments)
    return {
        "segments": [
            {"speakerLabel": "SPEAKER_00", "startSeconds": 0.0, "endSeconds": 15.0},
            {"speakerLabel": "SPEAKER_01", "startSeconds": 15.0, "endSeconds": 30.0},
            {"speakerLabel": "SPEAKER_00", "startSeconds": 30.0, "endSeconds": 44.0},
        ]
    }

