from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import pytest

from tocardoida.jobs import Jobs
from tocardoida.library import Library
from tocardoida.server import App


class Client:
    def __init__(self, base: str) -> None:
        self.base = base

    def request(
        self, method: str, path: str, body: bytes | None = None, headers: dict[str, str] | None = None
    ) -> tuple[int, bytes, dict[str, str]]:
        req = Request(self.base + path, data=body, method=method, headers=headers or {})
        try:
            with urlopen(req) as res:
                return res.status, res.read(), dict(res.headers)
        except HTTPError as e:
            return e.code, e.read(), dict(e.headers)

    def json(self, method: str, path: str, body: object = None) -> tuple[int, object]:
        data = None if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode())
        code, raw, _ = self.request(method, path, data)
        return code, json.loads(raw) if raw else None


@pytest.fixture
def library(tmp_path: Path) -> Library:
    return Library(tmp_path / 'library')


@pytest.fixture
def jobs(library: Library) -> Jobs:
    return Jobs(library, runner=lambda kind, song, work: None)


@pytest.fixture
def client(library: Library, jobs: Jobs, tmp_path: Path) -> Iterator[Client]:
    web = tmp_path / 'web'
    (web / 'js').mkdir(parents=True)
    (web / 'index.html').write_text('<!doctype html><title>t</title>')
    (web / 'js' / 'main.js').write_text('export {}')
    app = App(('127.0.0.1', 0), library, jobs, web_dir=web)
    thread = threading.Thread(target=app.serve_forever, daemon=True)
    thread.start()
    yield Client(f'http://127.0.0.1:{app.server_address[1]}')
    app.shutdown()
    app.server_close()


def make_analyzed(library: Library, name: str = 'song.mp3', data: bytes = b'abc') -> str:
    song = library.add(name, data)
    song.analysis_file.write_text(json.dumps({'bpm': 120, 'beats': [], 'downbeats': [], 'segments': []}))
    return song.id
