import pytest

from tocardoida.jobs import Jobs
from tocardoida.library import Library

from .conftest import Client, make_analyzed


def test_serves_page_and_modules(client: Client) -> None:
    code, _body, headers = client.request('GET', '/')
    assert code == 200
    assert headers['Content-Type'].startswith('text/html')
    code, _, headers = client.request('GET', '/js/main.js')
    assert code == 200
    assert 'javascript' in headers['Content-Type']


@pytest.mark.parametrize('path', ['/../pyproject.toml', '/js/../../secret', '/%2e%2e/x', '/nope.js'])
def test_static_files_cannot_escape_web_dir(client: Client, path: str) -> None:
    code, _, _ = client.request('GET', path)
    assert code == 404


def test_upload_queues_analysis(client: Client, jobs: Jobs) -> None:
    code, body = client.json('POST', '/api/upload?name=Song.mp3', b'audio-bytes')
    assert code == 200
    song_id = body['id']
    assert jobs.state('analyze', song_id) == 'queued'

    code, song = client.json('GET', f'/api/song/{song_id}')
    assert code == 200
    assert song['name'] == 'Song'
    assert song['status'] == 'queued'
    assert 'analysis' not in song

    code, songs = client.json('GET', '/api/library')
    assert [s['id'] for s in songs] == [song_id]


@pytest.mark.parametrize(
    ('path', 'body', 'expected'),
    [
        ('/api/upload?name=a.txt', b'x', 415),
        ('/api/upload?name=a.mp3', b'', 400),
    ],
)
def test_upload_rejects_bad_files(client: Client, path: str, body: bytes, expected: int) -> None:
    code, _ = client.json('POST', path, body)
    assert code == expected


def test_upload_too_large(client: Client, monkeypatch: pytest.MonkeyPatch) -> None:
    import tocardoida.server as server

    monkeypatch.setattr(server, 'MAX_UPLOAD', 4)
    code, _body = client.json('POST', '/api/upload?name=a.mp3', b'12345')
    assert code == 413


def test_analyzed_song_payload_includes_analysis_and_edits(client: Client, library: Library) -> None:
    song_id = make_analyzed(library)
    _code, song = client.json('GET', f'/api/song/{song_id}')
    assert song['status'] == 'done'
    assert song['analysis']['bpm'] == 120
    assert song['edited'] is None
    assert song['stems'] == 'none'


def test_sections_save_validate_and_revert(client: Client, library: Library) -> None:
    song_id = make_analyzed(library)
    url = f'/api/song/{song_id}/sections'

    assert client.json('PUT', url, b'not json')[0] == 400
    assert client.json('PUT', url, [{'start': 3, 'end': 1, 'label': 'x'}])[0] == 400
    assert client.json('PUT', url, [{'start': 0, 'end': 4, 'label': 'Verse'}]) == (200, {'ok': True})

    _, song = client.json('GET', f'/api/song/{song_id}')
    assert song['edited'] == {'segments': [{'start': 0.0, 'end': 4.0, 'label': 'Verse'}]}

    assert client.json('DELETE', url)[0] == 200
    _, song = client.json('GET', f'/api/song/{song_id}')
    assert song['edited'] is None


def test_stems_require_analysis(client: Client, library: Library, jobs: Jobs) -> None:
    pending = library.add('p.mp3', b'pending').id
    assert client.json('POST', f'/api/song/{pending}/stems')[0] == 409

    done = make_analyzed(library, data=b'done')
    assert client.json('POST', f'/api/song/{done}/stems')[0] == 200
    assert jobs.state('stems', done) == 'queued'


@pytest.mark.parametrize(
    ('method', 'path'),
    [
        ('GET', '/api/song/missing'),
        ('GET', '/api/song/missing/audio'),
        ('POST', '/api/song/missing/stems'),
        ('PUT', '/api/song/missing/sections'),
        ('DELETE', '/api/song/missing/sections'),
        ('GET', '/api/unknown'),
    ],
)
def test_unknown_routes_and_songs_are_404(client: Client, method: str, path: str) -> None:
    body = b'[]' if method == 'PUT' else None
    code, payload = client.json(method, path, body)
    assert code == 404
    assert payload == {'error': 'not found'}


def test_audio_supports_range_requests(client: Client, library: Library) -> None:
    song_id = library.add('r.mp3', bytes(range(100))).id
    url = f'/api/song/{song_id}/audio'

    code, body, headers = client.request('GET', url, headers={'Range': 'bytes=10-19'})
    assert code == 206
    assert body == bytes(range(10, 20))
    assert headers['Content-Range'] == 'bytes 10-19/100'

    code, body, _ = client.request('GET', url, headers={'Range': 'bytes=-5'})
    assert code == 206
    assert body == bytes(range(95, 100))

    code, _, headers = client.request('GET', url, headers={'Range': 'bytes=500-'})
    assert code == 416
    assert headers['Content-Range'] == 'bytes */100'

    code, body, _ = client.request('GET', url)
    assert code == 200
    assert len(body) == 100


def test_peaks_require_stems_and_are_served(client: Client, library: Library) -> None:
    song_id = make_analyzed(library)
    assert client.json('GET', f'/api/song/{song_id}/peaks')[0] == 404

    song = library.song(song_id)
    song.stems_dir.mkdir()
    for name in ('drums', 'bass', 'vocals', 'other'):
        song.stem(name).write_bytes(b'mp3')
    song.peaks_file.write_text('{"rate": 200, "stems": {}}')
    code, body, headers = client.request('GET', f'/api/song/{song_id}/peaks')
    assert code == 200
    assert headers['Content-Type'] == 'application/json'
    assert body == b'{"rate": 200, "stems": {}}'


def test_keeps_connections_open_but_closes_after_errors(client: Client) -> None:
    import http.client
    from urllib.parse import urlparse

    url = urlparse(client.base)
    conn = http.client.HTTPConnection(url.hostname, url.port)
    for _ in range(3):
        conn.request('GET', '/api/library')
        res = conn.getresponse()
        assert res.status == 200
        res.read()

    conn.request('PUT', '/api/song/missing/sections', body=b'[]')
    res = conn.getresponse()
    assert res.status == 404
    assert res.getheader('Connection') == 'close'
    conn.close()


def test_a_cut_off_upload_is_not_kept(client: Client, library: Library) -> None:
    import http.client

    host, port = client.base.removeprefix('http://').split(':')
    conn = http.client.HTTPConnection(host, int(port))
    conn.putrequest('POST', '/api/upload?name=a.mp3')
    conn.putheader('Content-Length', '1000')
    conn.endheaders()
    conn.send(b'only part of it')
    conn.sock.shutdown(1)
    assert conn.getresponse().status == 400
    conn.close()
    assert library.songs() == []
