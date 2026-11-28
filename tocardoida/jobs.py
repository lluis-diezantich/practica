from __future__ import annotations

import logging
import os
import queue
import shutil
import threading
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Literal

from .library import STEMS, Library, Song
from .peaks import compute_peaks, write_peaks

log = logging.getLogger(__name__)

Kind = Literal['analyze', 'stems']
State = Literal['queued', 'working', 'done', 'error']
Key = tuple[Kind, str]


def encode_stem(wav: Path, mp3: Path) -> bytes:
    """Encode one stem to MP3 and return its peaks."""
    import lameenc
    import numpy as np
    import soundfile as sf

    pcm, sr = sf.read(wav, dtype='int16', always_2d=True)
    enc = lameenc.Encoder()
    enc.set_bit_rate(160)
    enc.set_in_sample_rate(sr)
    enc.set_channels(pcm.shape[1])
    enc.set_quality(2)
    mp3.write_bytes(enc.encode(np.ascontiguousarray(pcm).tobytes()) + enc.flush())
    return compute_peaks(pcm, sr)


def encode_stems(demix_dir: Path, song: Song) -> None:
    song.stems_dir.mkdir(exist_ok=True)
    # The encoder releases the GIL, so threads encode the four stems in parallel (~3x faster).
    with ThreadPoolExecutor(len(STEMS)) as pool:
        futures = {s: pool.submit(encode_stem, demix_dir / f'{s}.wav', song.stem(s)) for s in STEMS}
        peaks = {s: f.result() for s, f in futures.items()}
    write_peaks(song, peaks)


def separation_devices() -> list[str]:
    import torch

    return ['mps', 'cpu'] if torch.backends.mps.is_available() else ['cpu']


def separate(audio: Path, demix_dir: Path, devices: list[str], demix: Callable[..., object]) -> str:
    """Run stem separation on the first device that works and return its name."""
    for i, device in enumerate(devices):
        try:
            demix([audio], demix_dir, device)
            return device
        except Exception:
            if i == len(devices) - 1:
                raise
            log.warning(
                '  stem separation on %s failed, retrying on %s', device, devices[i + 1], exc_info=True
            )
            shutil.rmtree(demix_dir, ignore_errors=True)
    raise ValueError('no devices given')


def run_allin1(kind: Kind, song: Song, work: Path) -> None:
    import allin1
    from allin1.demix import demix

    os.environ.setdefault('PYTORCH_ENABLE_MPS_FALLBACK', '1')
    demix_dir = work / 'demix'
    # Separation runs on the GPU when possible; allin1 then reuses the stems it finds in demix_dir.
    device = separate(song.audio, demix_dir, separation_devices(), demix)
    log.info('  stems separated on %s', device)
    if kind == 'analyze':
        # natten 0.15.1 has no GPU kernels, so the analysis model stays on the CPU.
        allin1.analyze(
            song.audio,
            out_dir=song.dir,
            demix_dir=demix_dir,
            spec_dir=work / 'spec',
            keep_byproducts=True,
            multiprocess=False,
            device='cpu',
        )
    encode_stems(demix_dir / 'htdemucs' / song.audio.stem, song)


def format_duration(seconds: float) -> str:
    s = round(seconds)
    return f'{s // 60}:{s % 60:02d}'


class Jobs:
    """Runs analysis and stem separation one at a time in a background thread."""

    def __init__(self, library: Library, runner: Callable[[Kind, Song, Path], None] = run_allin1) -> None:
        self.library = library
        self.runner = runner
        self._queue: queue.Queue[Key] = queue.Queue()
        self._state: dict[Key, State] = {}
        self._started: dict[Key, float] = {}
        self._lock = threading.Lock()

    def enqueue(self, kind: Kind, song_id: str) -> None:
        key = (kind, song_id)
        with self._lock:
            if self._state.get(key) in ('queued', 'working'):
                return
            self._state[key] = 'queued'
        self._queue.put(key)

    def state(self, kind: Kind, song_id: str) -> State | None:
        return self._state.get((kind, song_id))

    def elapsed(self, kind: Kind, song_id: str) -> int | None:
        key = (kind, song_id)
        if self._state.get(key) != 'working':
            return None
        return round(time.time() - self._started[key])

    def start(self) -> threading.Thread:
        thread = threading.Thread(target=self._loop, name='jobs', daemon=True)
        thread.start()
        return thread

    def run_next(self) -> None:
        kind, song_id = key = self._queue.get()
        self._state[key] = 'working'
        self._started[key] = time.time()
        name = song_id
        try:
            song = self.library.song(song_id)
            name = song.name
            log.info('▶ %s: %s', kind, name)
            self.runner(kind, song, self.library.work)
            self._state[key] = 'done'
            log.info('✔ %s finished: %s (%s)', kind, name, format_duration(time.time() - self._started[key]))
        except Exception:
            self._state[key] = 'error'
            log.exception('✘ %s failed: %s', kind, name)
        finally:
            shutil.rmtree(self.library.work, ignore_errors=True)

    def _loop(self) -> None:
        while True:
            self.run_next()
