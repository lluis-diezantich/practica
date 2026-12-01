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

from .library import STEMS, Library, Song, write_atomic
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
    # A stem only counts as made once all four files exist, so none may be left half written.
    write_atomic(mp3, enc.encode(np.ascontiguousarray(pcm).tobytes()) + enc.flush())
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
        try:
            encode_stems(demix_dir / 'htdemucs' / song.audio.stem, song)
        except Exception as e:
            raise StemsFailed(str(e) or type(e).__name__) from e
        return
    encode_stems(demix_dir / 'htdemucs' / song.audio.stem, song)


class StemsFailed(Exception):
    """An analysis that worked, but whose stems couldn't be made."""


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
        self._errors: dict[Key, str] = {}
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

    def error(self, kind: Kind, song_id: str) -> str | None:
        """Why the last job of this kind failed, for the page."""
        return self._errors.get((kind, song_id))

    def _set(self, key: Key, state: State, error: str | None = None) -> None:
        with self._lock:
            self._state[key] = state
            if error is None:
                self._errors.pop(key, None)
            else:
                self._errors[key] = error

    def elapsed(self, kind: Kind, song_id: str) -> int | None:
        key = (kind, song_id)
        started = self._started.get(key)
        if self._state.get(key) != 'working' or started is None:
            return None
        return round(time.time() - started)

    def start(self) -> threading.Thread:
        # Left over from a run that was stopped mid-job.
        shutil.rmtree(self.library.work, ignore_errors=True)
        thread = threading.Thread(target=self._loop, name='jobs', daemon=True)
        thread.start()
        return thread

    def run_next(self) -> None:
        kind, song_id = key = self._queue.get()
        self._started[key] = time.time()
        self._set(key, 'working')
        name = song_id
        # A folder of its own: allin1 reuses files it finds, so another song's must never be there.
        work = self.library.work / song_id
        shutil.rmtree(work, ignore_errors=True)
        try:
            song = self.library.song(song_id)
            name = song.name
            log.info('▶ %s: %s', kind, name)
            self.runner(kind, song, work)
            self._set(key, 'done')
            log.info('✔ %s finished: %s (%s)', kind, name, format_duration(time.time() - self._started[key]))
        except StemsFailed as e:
            self._set(key, 'done')
            self._set(('stems', song_id), 'error', f'the stems could not be made: {e}')
            log.exception('✘ stems failed after the analysis: %s', name)
        except Exception as e:
            self._set(key, 'error', str(e) or type(e).__name__)
            log.exception('✘ %s failed: %s', kind, name)
        finally:
            shutil.rmtree(work, ignore_errors=True)

    def _loop(self) -> None:
        while True:
            self.run_next()
