from __future__ import annotations

from pathlib import Path


UPLOAD_DIR = Path("/app/uploads")


def resolve_upload_path(storage_key: str) -> Path:
    # Chặn path traversal cơ bản
    name = Path(storage_key).name
    return UPLOAD_DIR / name

