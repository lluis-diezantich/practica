from __future__ import annotations

import argparse
import logging
from pathlib import Path

from .jobs import Jobs
from .library import Library
from .server import App

DEFAULT_LIBRARY = Path(__file__).resolve().parent.parent / 'library'


def main() -> None:
    parser = argparse.ArgumentParser(description='Song structure player and analyzer.')
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8000)
    parser.add_argument('--library', type=Path, default=DEFAULT_LIBRARY, help='where songs are stored')
    parser.add_argument('--verbose', action='store_true', help='log every HTTP request')
    args = parser.parse_args()

    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format='%(asctime)s %(message)s',
        datefmt='%H:%M:%S',
    )
    for noisy in ('httpx', 'httpcore', 'huggingface_hub'):
        logging.getLogger(noisy).setLevel(logging.WARNING)

    library = Library(args.library)
    jobs = Jobs(library)
    for song in library.songs():
        if not song.analyzed:
            jobs.enqueue('analyze', song.id)
    jobs.start()

    app = App((args.host, args.port), library, jobs)
    logging.info('Open http://localhost:%d', args.port)
    try:
        app.serve_forever()
    except KeyboardInterrupt:
        logging.info('Stopped')


if __name__ == '__main__':
    main()
