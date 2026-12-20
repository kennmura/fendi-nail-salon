#!/usr/bin/env python3
"""Export the reusable booking source from this project or an extracted starter."""

import argparse
import json
import os
from pathlib import Path
import re
import stat
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
ARCHIVE_ROOT = 'Website-Booking-Starter/'
# Include authored code, schemas, required build tools and static fixture files.
# Runtime stores and asset folders are deliberately outside the search roots.
ROOT_FILES = (
    '.gitignore', 'README.md', 'START-HERE.md', 'package.json', 'package-lock.json',
    'cloudflare-env.d.ts', 'components.json', 'drizzle.config.ts', 'eslint.config.mjs',
    'next.config.ts', 'postcss.config.mjs', 'tsconfig.json', 'vite.config.ts',
    'public/favicon.svg', 'integration/booking.html', 'scripts/export-template.py',
    'scripts/vite/sites-vite-plugin.LICENSE',
    'vendor/shadcn-tailwind-4.13.0.css', 'vendor/shadcn-tailwind-4.13.0.LICENSE.md',
    'tests/fixtures/logo.jpg', 'tests/fixtures/logo.png',
    'tests/fixtures/over-pixels.png', 'tests/fixtures/over-width.png',
)
SOURCE_TYPES = {
    'app': {'.ts', '.tsx', '.css'}, 'components': {'.ts', '.tsx', '.css'},
    'db': {'.ts'}, 'hooks': {'.ts', '.tsx'}, 'lib': {'.ts', '.mts'},
    'worker': {'.ts'}, 'scripts': {'.mjs', '.ts', '.sh'}, 'tests': {'.mjs'},
}
SCHEMA_PATH = re.compile(r'drizzle/(?:\d{4}_[\w-]+\.sql|meta/(?:\d{4}_snapshot|_journal)\.json)\Z')
NON_SOURCE_DIRS = {'node_modules', 'dist', 'coverage', 'out', 'build', 'tmp', 'data', 'uploads', '__pycache__'}
SENSITIVE_TEXT = re.compile(rb'appgprj_[A-Za-z0-9]{12,}|-----BEGIN (?:\w+ )*PRIVATE KEY-----|\bgh[pousr]_[A-Za-z0-9]{24,}\b|\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}\b')
MAX_FILES = 1000
MAX_FILE_BYTES = 8 * 1024 * 1024
MAX_TOTAL_BYTES = 32 * 1024 * 1024


def candidates():
    selected = set(ROOT_FILES)
    for name in (*SOURCE_TYPES, 'drizzle'):
        folder = ROOT / name
        if folder.is_symlink() or not folder.is_dir():
            raise ValueError(f'Expected source directory {name}')
        for parent, dirs, files in os.walk(folder, followlinks=False):
            dirs[:] = sorted(d for d in dirs if not d.startswith('.') and d not in NON_SOURCE_DIRS and not (Path(parent)/d).is_symlink())
            for file in files:
                if file.startswith('.'):
                    continue
                path = Path(parent) / file
                short = path.relative_to(ROOT).as_posix()
                if (name == 'drizzle' and SCHEMA_PATH.fullmatch(short)) or (name in SOURCE_TYPES and path.suffix in SOURCE_TYPES[name]):
                    selected.add(short)
                    if len(selected) > MAX_FILES:
                        raise ValueError('Too many source files for this starter')
    return sorted(selected | {'.openai/hosting.json', '.npmrc'})


def source_bytes(name):
    if name == '.openai/hosting.json':
        return (json.dumps({'d1': 'DB', 'r2': 'BUCKET'}, indent=2) + '\n').encode()
    if name == '.npmrc':
        return b'fund=false\nupdate-notifier=false\n'
    source = ROOT / name
    if source.resolve() != source or not source.is_file() or source.stat().st_size > MAX_FILE_BYTES:
        raise ValueError(f'Expected a bounded regular source file at {name}')
    data = source.read_bytes()
    if SENSITIVE_TEXT.search(data):
        raise ValueError(f'Remove client identity or credentials from reusable source at {name}')
    return data


def export(destination):
    destination = destination.resolve()
    if destination.suffix.lower() != '.zip':
        raise ValueError('Choose a ZIP destination')
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=destination.parent, prefix='.booking-export-', delete=False) as handle:
        temporary = Path(handle.name)
    try:
        total = 0
        files = candidates()
        with ZipFile(temporary, 'w', compression=ZIP_DEFLATED, compresslevel=9) as archive:
            for name in files:
                payload = source_bytes(name)
                total += len(payload)
                if total > MAX_TOTAL_BYTES:
                    raise ValueError('Source exceeds the starter archive size limit')
                entry = ZipInfo(ARCHIVE_ROOT + name, (1980, 1, 1, 0, 0, 0))
                entry.create_system = 3
                mode = 0o755 if name.endswith('.sh') or name == 'scripts/export-template.py' else 0o644
                entry.external_attr = (stat.S_IFREG | mode) << 16
                archive.writestr(entry, payload, compress_type=ZIP_DEFLATED, compresslevel=9)
        os.replace(temporary, destination)
        print(f'{destination} ({len(files)} source files)')
    finally:
        temporary.unlink(missing_ok=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', nargs='?', type=Path, default=Path('Website-Booking-Starter.zip'))
    options = parser.parse_args()
    try:
        export(options.destination)
    except (OSError, ValueError) as error:
        parser.exit(1, f'Export failed. {error}\n')
