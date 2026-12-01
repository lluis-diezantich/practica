from __future__ import annotations

import json
import logging
import mimetypes
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

from .jobs import Jobs
from .library import InvalidInput, Library, NotFound, Song, UnsupportedFile
from .peaks import ensure_peaks

log = logging.getLogger(__name__)

WEB_DIR = Path(__file__).resolve().parent.parent / 'web'
MAX_UPLOAD = 300 * 1024 * 1024
MAX_JSON = 1024 * 1024
CHUNK = 1 << 16

Query = dict[str, list[str]]


class HttpError(Exception):
    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class App(ThreadingHTTPServer):
    daemon_threads = True
    # The page requests many modules at once; the default backlog of 5 made the server drop connections.
    request_queue_size = 128

    def __init__(
        self, address: tuple[str, int], library: Library, jobs: Jobs, web_dir: Path = WEB_DIR
    ) -> None:
        super().__init__(address, Handler)
        self.library = library
        self.jobs = jobs
        self.web_dir = web_dir.resolve()


def song_state(app: App, song: Song) -> str:
    return 'done' if song.analyzed else app.jobs.state('analyze', song.id) or 'queued'


def stems_state(app: App, song: Song) -> str:
    return 'ready' if song.has_stems else app.jobs.state('stems', song.id) or 'none'


class Handler(BaseHTTPRequestHandler):
    server: App
    protocol_version = 'HTTP/1.1'

    def log_message(self, format: str, *args: Any) -> None:
        log.debug('%s %s', self.address_string(), format % args)

    def do_GET(self) -> None:
        self._dispatch(self._get)

    def do_POST(self) -> None:
        self._dispatch(self._post)

    def do_PUT(self) -> None:
        self._dispatch(self._put)

    def do_DELETE(self) -> None:
        self._dispatch(self._delete)

    def _dispatch(self, handler: Any) -> None:
        try:
            url = urlparse(self.path)
            parts = [unquote(p) for p in url.path.strip('/').split('/')]
            if not handler(parts, parse_qs(url.query)):
                raise NotFound(self.path)
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True
        except Exception as e:
            # The request body may be unread, so don't reuse this connection for another request.
            self.close_connection = True
            self._error(e)

    def _error(self, e: Exception) -> None:
        if isinstance(e, HttpError):
            self._json(e.code, {'error': e.message})
        elif isinstance(e, UnsupportedFile):
            self._json(415, {'error': str(e)})
        elif isinstance(e, InvalidInput):
            self._json(400, {'error': str(e)})
        elif isinstance(e, NotFound):
            self._json(404, {'error': 'not found'})
        else:
            log.exception('unhandled error for %s %s', self.command, self.path, exc_info=e)
            self._json(500, {'error': 'server error'})

    def _get(self, parts: list[str], _: Query) -> bool:
        app = self.server
        if parts[0] != 'api':
            self._static(parts)
            return True
        if parts == ['api', 'library']:
            songs = [{'id': s.id, 'name': s.name, 'status': song_state(app, s)} for s in app.library.songs()]
            self._json(200, songs)
            return True
        if len(parts) < 3 or parts[1] != 'song':
            return False
        song = app.library.song(parts[2])
        rest = parts[3:]
        if not rest:
            self._json(200, self._song_payload(song))
        elif rest == ['audio']:
            self._file(song.audio)
        elif len(rest) == 2 and rest[0] == 'stem':
            self._file(song.stem(rest[1]))
        elif rest == ['peaks']:
            if not song.has_stems:
                raise NotFound(song.id)
            ensure_peaks(song)
            self._file(song.peaks_file, cache='no-cache')
        else:
            return False
        return True

    def _song_payload(self, song: Song) -> dict[str, Any]:
        app = self.server
        out: dict[str, Any] = {
            'id': song.id,
            'name': song.name,
            'status': song_state(app, song),
            'elapsed': app.jobs.elapsed('analyze', song.id),
            'stems': stems_state(app, song),
            'stemsElapsed': app.jobs.elapsed('stems', song.id),
            'error': app.jobs.error('analyze', song.id),
            'stemsError': app.jobs.error('stems', song.id),
        }
        if song.analyzed:
            out['analysis'] = song.analysis()
            out['edited'] = song.edits()
        return out

    def _post(self, parts: list[str], query: Query) -> bool:
        app = self.server
        if parts == ['api', 'upload']:
            name = query.get('name', ['song'])[0]
            song = app.library.add(name, self._body(MAX_UPLOAD))
            if not song.analyzed:
                app.jobs.enqueue('analyze', song.id)
            self._json(200, {'id': song.id})
            return True
        if len(parts) == 4 and parts[1] == 'song' and parts[3] == 'stems':
            song = app.library.song(parts[2])
            if not song.analyzed:
                raise HttpError(409, 'song is not analyzed yet')
            # An analysis still running makes the stems itself.
            if not song.has_stems and app.jobs.state('analyze', song.id) != 'working':
                app.jobs.enqueue('stems', song.id)
            self._json(200, {'ok': True})
            return True
        return False

    def _put(self, parts: list[str], _: Query) -> bool:
        if len(parts) == 4 and parts[1] == 'song' and parts[3] == 'sections':
            song = self.server.library.song(parts[2])
            try:
                segments = json.loads(self._body(MAX_JSON))
            except ValueError:
                raise HttpError(400, 'invalid JSON') from None
            song.save_edits(segments)
            self._json(200, {'ok': True})
            return True
        return False

    def _delete(self, parts: list[str], _: Query) -> bool:
        if len(parts) == 4 and parts[1] == 'song' and parts[3] == 'sections':
            self.server.library.song(parts[2]).clear_edits()
            self._json(200, {'ok': True})
            return True
        return False

    def _body(self, limit: int) -> bytes:
        length = self.headers.get('Content-Length')
        if length is None or not length.isdigit():
            raise HttpError(411, 'Content-Length required')
        if int(length) > limit:
            raise HttpError(413, 'file too large')
        data = self.rfile.read(int(length))
        # The page went away mid-upload (a reload): don't keep half a song.
        if len(data) != int(length):
            raise HttpError(400, 'upload incomplete')
        return data

    def _json(self, code: int, body: Any) -> None:
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        if self.close_connection:
            self.send_header('Connection', 'close')
        self.end_headers()
        self.wfile.write(data)

    def _static(self, parts: list[str]) -> None:
        root = self.server.web_dir
        path = (root / '/'.join(parts)).resolve()
        if path.is_dir():
            path = path / 'index.html'
        if root not in path.parents:
            raise NotFound(self.path)
        self._file(path, cache='no-cache')

    def _file(self, path: Path, cache: str = 'private, max-age=3600') -> None:
        if not path.is_file():
            raise NotFound(str(path))
        size = path.stat().st_size
        start, end = 0, size - 1
        match = re.fullmatch(r'bytes=(\d*)-(\d*)', self.headers.get('Range', ''))
        ranged = bool(match and (match[1] or match[2]))
        if ranged:
            if match[1]:
                start = int(match[1])
                end = min(int(match[2]) if match[2] else end, size - 1)
            else:
                start = max(0, size - int(match[2]))
            if start > end:
                self.send_response(416)
                self.send_header('Content-Range', f'bytes */{size}')
                self.send_header('Content-Length', '0')
                self.end_headers()
                return
        ctype = mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
        if ctype.startswith('text/') or ctype == 'application/javascript':
            ctype += '; charset=utf-8'
        self.send_response(206 if ranged else 200)
        self.send_header('Content-Type', ctype)
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Length', str(end - start + 1))
        self.send_header('Cache-Control', cache)
        if ranged:
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.end_headers()
        with path.open('rb') as f:
            f.seek(start)
            left = end - start + 1
            while left > 0 and (chunk := f.read(min(CHUNK, left))):
                self.wfile.write(chunk)
                left -= len(chunk)
