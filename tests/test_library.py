import pytest

from tocardoida.library import InvalidInput, Library, NotFound, validate_segments


def test_add_is_content_addressed(library: Library) -> None:
    a = library.add('One.mp3', b'same bytes')
    b = library.add('Other name.mp3', b'same bytes')
    assert a.id == b.id
    assert a.name == 'One'
    assert a.audio.read_bytes() == b'same bytes'


@pytest.mark.parametrize(('name', 'data'), [('notes.txt', b'x'), ('noext', b'x'), ('song.mp3', b'')])
def test_add_rejects_bad_uploads(library: Library, name: str, data: bytes) -> None:
    with pytest.raises(InvalidInput):
        library.add(name, data)


@pytest.mark.parametrize('song_id', ['missing', '../etc', 'a/b', ''])
def test_song_lookup_rejects_unknown_or_unsafe_ids(library: Library, song_id: str) -> None:
    with pytest.raises(NotFound):
        library.song(song_id)


def test_edits_round_trip(library: Library) -> None:
    song = library.add('s.wav', b'x')
    assert song.edits() is None
    song.save_edits([{'start': 0, 'end': 1.5, 'label': ' verse '}])
    assert song.edits() == {'segments': [{'start': 0.0, 'end': 1.5, 'label': 'verse'}]}
    song.clear_edits()
    assert song.edits() is None


@pytest.mark.parametrize(
    'segments',
    [
        {},
        [1],
        [{'start': 2, 'end': 1, 'label': 'a'}],
        [{'start': -1, 'end': 1, 'label': 'a'}],
        [{'start': True, 'end': 1, 'label': 'a'}],
        [{'start': 0, 'end': 1, 'label': '  '}],
        [{'start': 0, 'end': 1, 'label': 'x' * 101}],
        [{'start': 0, 'end': 1}],
        [{'start': 0, 'end': float('inf'), 'label': 'a'}],
    ],
)
def test_validate_segments_rejects_bad_input(segments: object) -> None:
    with pytest.raises(InvalidInput):
        validate_segments(segments)
