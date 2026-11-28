import base64
import json

import pytest

from tocardoida.library import STEMS, Library
from tocardoida.peaks import PEAKS_PER_SECOND, compute_peaks, ensure_peaks

np = pytest.importorskip('numpy')
sf = pytest.importorskip('soundfile')


def test_compute_peaks_has_one_value_per_window_and_tracks_loudness() -> None:
    sr = 8000
    quiet = np.full((sr, 2), 1000, dtype=np.int16)
    loud = np.full((sr, 2), 30000, dtype=np.int16)
    peaks = compute_peaks(np.concatenate([quiet, loud]), sr)
    assert len(peaks) == 2 * PEAKS_PER_SECOND
    assert 0 < peaks[0] < peaks[-1] <= 255


def test_compute_peaks_handles_silence_and_partial_windows() -> None:
    peaks = compute_peaks(np.zeros(123, dtype=np.int16), 8000)
    assert len(peaks) == 4
    assert set(peaks) == {0}


def test_ensure_peaks_builds_peaks_from_existing_stems(library: Library) -> None:
    song = library.add('s.mp3', b'x')
    song.stems_dir.mkdir()
    for i, name in enumerate(STEMS):
        tone = (np.sin(np.linspace(0, 400, 8000)) * 3000 * (i + 1)).astype(np.int16)
        sf.write(song.stem(name), tone, 8000, format='WAV')
    ensure_peaks(song)
    data = json.loads(song.peaks_file.read_text())
    assert data['rate'] == PEAKS_PER_SECOND
    sizes = {name: len(base64.b64decode(v)) for name, v in data['stems'].items()}
    assert sizes == dict.fromkeys(STEMS, PEAKS_PER_SECOND)
    first = base64.b64decode(data['stems']['drums'])
    last = base64.b64decode(data['stems']['other'])
    assert max(first) < max(last)
