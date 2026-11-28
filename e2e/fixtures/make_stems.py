"""Regenerates the tiny test stems in e2e/fixtures/stems (run: uv run python e2e/fixtures/make_stems.py)."""

import base64
import json
from pathlib import Path

import lameenc
import numpy as np

from tocardoida.peaks import PEAKS_PER_SECOND, compute_peaks

RATE, SECONDS = 8000, 24
OUT = Path(__file__).parent / 'stems'
t = np.arange(RATE * SECONDS) / RATE
beat = np.exp(-((t - 0.5) % 0.5) * 30)
shapes = {
    'drums': np.sin(2 * np.pi * 90 * t) * beat,
    'bass': np.sin(2 * np.pi * 55 * t) * 0.5,
    'vocals': np.sin(2 * np.pi * 330 * t) * ((t >= 12.5) & (t < 20.5)) * 0.8,
    'other': np.sin(2 * np.pi * 440 * t) * 0.2,
}
peaks = {}
for name, wave in shapes.items():
    pcm = (wave * 20000).astype(np.int16).reshape(-1, 1)
    enc = lameenc.Encoder()
    enc.set_bit_rate(8)
    enc.set_in_sample_rate(RATE)
    enc.set_channels(1)
    (OUT / f'{name}.mp3').write_bytes(enc.encode(pcm.tobytes()) + enc.flush())
    peaks[name] = base64.b64encode(compute_peaks(pcm, RATE)).decode()
(OUT / 'peaks.json').write_text(json.dumps({'rate': PEAKS_PER_SECOND, 'stems': peaks}))
