from __future__ import annotations

import hashlib
import json
import math
import os
import secrets
from dataclasses import dataclass
from functools import cached_property
from pathlib import Path
from typing import Any

STEMS = ('drums', 'bass', 'vocals', 'other')
AUDIO_EXTS = frozenset({'.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.aiff', '.aif'})
MAX_LABEL = 100


class NotFound(LookupError):
    pass


def write_atomic(path: Path, data: bytes | str) -> None:
    """Write a whole file or nothing: a crash mid-write leaves the old file (or none), never half of one."""
    tmp = path.with_name(f'.{path.name}.{secrets.token_hex(4)}.tmp')
    try:
        if isinstance(data, str):
            tmp.write_text(data)
        else:
            tmp.write_bytes(data)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


class InvalidInput(ValueError):
    pass


class UnsupportedFile(InvalidInput):
    pass


@dataclass(frozen=True)
class Song:
    id: str
    dir: Path

    @cached_property
    def meta(self) -> dict[str, Any]:
        return json.loads((self.dir / 'meta.json').read_text())

    @property
    def name(self) -> str:
        return self.meta['name']

    @property
    def audio(self) -> Path:
        return self.dir / f'audio{self.meta["ext"]}'

    @property
    def analysis_file(self) -> Path:
        return self.dir / 'audio.json'

    @property
    def edits_file(self) -> Path:
        return self.dir / 'edited.json'

    @property
    def stems_dir(self) -> Path:
        return self.dir / 'stems'

    @property
    def peaks_file(self) -> Path:
        return self.stems_dir / 'peaks.json'

    def stem(self, name: str) -> Path:
        if name not in STEMS:
            raise NotFound(name)
        return self.stems_dir / f'{name}.mp3'

    @property
    def analyzed(self) -> bool:
        return self.analysis_file.exists()

    @property
    def has_stems(self) -> bool:
        return all(self.stem(s).exists() for s in STEMS)

    def analysis(self) -> dict[str, Any]:
        return json.loads(self.analysis_file.read_text())

    def edits(self) -> dict[str, Any] | None:
        return json.loads(self.edits_file.read_text()) if self.edits_file.exists() else None

    def save_edits(self, segments: list[dict[str, Any]]) -> None:
        write_atomic(self.edits_file, json.dumps({'segments': validate_segments(segments)}))

    def clear_edits(self) -> None:
        self.edits_file.unlink(missing_ok=True)


class Library:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.work = root / '_work'
        root.mkdir(parents=True, exist_ok=True)

    def song(self, song_id: str) -> Song:
        if not song_id.isalnum() or not (self.root / song_id / 'meta.json').exists():
            raise NotFound(song_id)
        return Song(song_id, self.root / song_id)

    def songs(self) -> list[Song]:
        dirs = [d for d in self.root.iterdir() if (d / 'meta.json').exists()]
        dirs.sort(key=lambda d: d.stat().st_mtime, reverse=True)
        return [Song(d.name, d) for d in dirs]

    def add(self, filename: str, data: bytes) -> Song:
        ext = Path(filename).suffix.lower()
        if ext not in AUDIO_EXTS:
            raise UnsupportedFile(f'unsupported file type: {ext or "none"}')
        if not data:
            raise InvalidInput('empty file')
        song_id = hashlib.sha256(data).hexdigest()[:16]
        d = self.root / song_id
        if not (d / 'meta.json').exists():
            d.mkdir(parents=True, exist_ok=True)
            write_atomic(d / f'audio{ext}', data)
            # Written last: a song only counts once it has its details.
            write_atomic(d / 'meta.json', json.dumps({'name': Path(filename).stem, 'ext': ext}))
        return Song(song_id, d)


def validate_segments(segments: Any) -> list[dict[str, Any]]:
    if not isinstance(segments, list):
        raise InvalidInput('sections must be a list')
    clean = []
    for seg in segments:
        if not isinstance(seg, dict):
            raise InvalidInput('each section must be an object')
        start, end, label = seg.get('start'), seg.get('end'), seg.get('label')
        numbers = all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in (start, end))
        if not numbers or not all(math.isfinite(v) for v in (start, end)) or not 0 <= start < end:
            raise InvalidInput('section start/end must be numbers with 0 <= start < end')
        if not isinstance(label, str) or not label.strip() or len(label) > MAX_LABEL:
            raise InvalidInput(f'section label must be 1-{MAX_LABEL} characters')
        clean.append({'start': float(start), 'end': float(end), 'label': label.strip()})
    return clean
