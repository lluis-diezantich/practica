"""Small loudness summaries ("peaks") of each stem, so the page can draw stem waveforms cheaply."""

from __future__ import annotations

import base64
import json
import threading
from typing import TYPE_CHECKING

from .library import STEMS, Song

if TYPE_CHECKING:
    import numpy as np

PEAKS_PER_SECOND = 200
# Below 1 lifts quiet passages so they stay visible next to loud ones.
CURVE = 0.6

_lock = threading.Lock()


def compute_peaks(pcm: np.ndarray, sample_rate: int) -> bytes:
    """One byte (0-255) per 1/PEAKS_PER_SECOND s: the loudest sample in that window, across channels."""
    import numpy as np

    level = np.abs(pcm.astype(np.int32))
    if level.ndim == 2:
        level = level.max(axis=1)
    window = max(1, round(sample_rate / PEAKS_PER_SECOND))
    count = -(-len(level) // window)
    padded = np.zeros(count * window, dtype=np.int32)
    padded[: len(level)] = level
    loudest = padded.reshape(count, window).max(axis=1) / 32768
    return (np.power(loudest, CURVE) * 255).round().clip(0, 255).astype(np.uint8).tobytes()


def write_peaks(song: Song, peaks: dict[str, bytes]) -> None:
    payload = {
        'rate': PEAKS_PER_SECOND,
        'stems': {name: base64.b64encode(peaks[name]).decode() for name in STEMS},
    }
    tmp = song.peaks_file.with_suffix('.tmp')
    tmp.write_text(json.dumps(payload))
    tmp.replace(song.peaks_file)


def ensure_peaks(song: Song) -> None:
    """Compute peaks from the stem MP3s for songs separated before peaks existed."""
    with _lock:
        if song.peaks_file.exists():
            return
        import soundfile as sf

        peaks = {}
        for name in STEMS:
            pcm, sr = sf.read(song.stem(name), dtype='int16', always_2d=True)
            peaks[name] = compute_peaks(pcm, sr)
        write_peaks(song, peaks)
