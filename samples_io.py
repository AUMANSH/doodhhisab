"""Unpack only the expected synthetic inputs. Rebuild with python samples_io.py --pack."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent


def members():
    for part, prefix, n in [('demo','D',8), ('target','T',36)]:
        for name in ['labels.json', 'register.csv']+[f'{prefix}{i:03d}.jpg' for i in range(1, n+1)]:
            yield 'samples/'+part+'/'+name


def ensure_samples():
    with ZipFile(ROOT/'slips.zip') as z:
        for name in members():
            dest = ROOT/name
            if not dest.exists():
                dest.parent.mkdir(exist_ok=True, parents=True)
                dest.write_bytes(z.read(name))


if __name__ == '__main__':
    import sys
    if sys.argv[1:] == ['--pack']:
        with ZipFile(ROOT/'slips.zip', 'w', ZIP_DEFLATED) as z:
            for name in members():
                z.write(ROOT/name, name)
    else:
        ensure_samples()
