from pathlib import Path

import pytest

from tocardoida.jobs import Jobs, StemsFailed, format_duration, separate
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
    assert not (library.work / song.id).exists()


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


def test_each_job_starts_without_another_songs_leftovers(library: Library) -> None:
    seen: list[list[str]] = []

    def runner(kind: str, song: Song, work: Path) -> None:
        seen.append(sorted(p.name for p in library.work.rglob('*')))
        work.mkdir(parents=True)
        (work / 'audio.npy').write_bytes(b'from this song')

    # As if the app was stopped mid-job: a spectrogram left behind with the shared name.
    (library.work / 'old').mkdir(parents=True)
    (library.work / 'old' / 'audio.npy').write_bytes(b'stale')
    jobs = Jobs(library, runner=runner)
    jobs.start()
    assert not library.work.exists()
    jobs = Jobs(library, runner=runner)
    for data in (b'1', b'2'):
        jobs.enqueue('analyze', library.add('a.mp3', data).id)
    jobs.run_next()
    jobs.run_next()
    assert seen == [[], []]


def test_failures_keep_their_reason_and_stems_failing_after_an_analysis_show_as_stems(
    library: Library,
) -> None:
    def runner(kind: str, song: Song, work: Path) -> None:
        if song.name == 'broken':
            raise RuntimeError('the file has no sound')
        raise StemsFailed('disk full')

    jobs = Jobs(library, runner=runner)
    broken = library.add('broken.mp3', b'1')
    halfway = library.add('halfway.mp3', b'2')
    jobs.enqueue('analyze', broken.id)
    jobs.enqueue('analyze', halfway.id)
    jobs.run_next()
    jobs.run_next()
    assert jobs.state('analyze', broken.id) == 'error'
    assert jobs.error('analyze', broken.id) == 'the file has no sound'
    assert jobs.state('analyze', halfway.id) == 'done'
    assert jobs.state('stems', halfway.id) == 'error'
    assert 'disk full' in jobs.error('stems', halfway.id)
