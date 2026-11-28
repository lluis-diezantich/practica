from pathlib import Path

import pytest

from tocardoida.jobs import Jobs, format_duration, separate
from tocardoida.library import Library, Song


def test_job_runs_and_reports_done(library: Library) -> None:
    calls: list[tuple[str, str]] = []

    def runner(kind: str, song: Song, work: Path) -> None:
        work.mkdir(parents=True)
        calls.append((kind, song.id))

    jobs = Jobs(library, runner=runner)
    song = library.add('a.mp3', b'1')
    jobs.enqueue('analyze', song.id)
    assert jobs.state('analyze', song.id) == 'queued'
    jobs.run_next()
    assert calls == [('analyze', song.id)]
    assert jobs.state('analyze', song.id) == 'done'
    assert not library.work.exists()


def test_duplicate_enqueue_is_ignored(library: Library) -> None:
    jobs = Jobs(library, runner=lambda *_: None)
    song = library.add('a.mp3', b'1')
    jobs.enqueue('stems', song.id)
    jobs.enqueue('stems', song.id)
    jobs.run_next()
    assert jobs._queue.empty()


def test_failing_job_is_marked_error_and_worker_survives(library: Library) -> None:
    def runner(kind: str, song: Song, work: Path) -> None:
        raise RuntimeError('boom')

    jobs = Jobs(library, runner=runner)
    jobs.enqueue('analyze', 'doesnotexist')
    jobs.run_next()
    assert jobs.state('analyze', 'doesnotexist') == 'error'

    song = library.add('b.mp3', b'2')
    jobs.enqueue('analyze', song.id)
    jobs.run_next()
    assert jobs.state('analyze', song.id) == 'error'


def test_format_duration() -> None:
    assert format_duration(0) == '0:00'
    assert format_duration(342.4) == '5:42'


def test_separate_uses_first_working_device(tmp_path: Path) -> None:
    tried: list[str] = []

    def demix(paths: list[Path], out: Path, device: str) -> None:
        tried.append(device)
        out.mkdir(parents=True, exist_ok=True)
        if device == 'mps':
            (out / 'partial.wav').write_bytes(b'x')
            raise RuntimeError('gpu failed')

    out = tmp_path / 'demix'
    assert separate(tmp_path / 'a.mp3', out, ['mps', 'cpu'], demix) == 'cpu'
    assert tried == ['mps', 'cpu']
    assert not (out / 'partial.wav').exists()


def test_separate_raises_when_every_device_fails(tmp_path: Path) -> None:
    def demix(*_: object) -> None:
        raise RuntimeError('nope')

    with pytest.raises(RuntimeError, match='nope'):
        separate(tmp_path / 'a.mp3', tmp_path / 'demix', ['mps', 'cpu'], demix)
