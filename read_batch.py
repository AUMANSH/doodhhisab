"""Read a fresh directory of photos into a portable desk JSON, without accessing labels."""
import argparse
import base64
import json
import mimetypes
from pathlib import Path
from patram import MODEL, Reader, parse


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("folder", type=Path)
    cli.add_argument("--mode", default="nf4", choices=["nf4","int8","bf16"])
    cli.add_argument("--revision")
    cli.add_argument("--out", type=Path, required=True)
    args = cli.parse_args()
    inputs = sorted(p for p in args.folder.iterdir() if p.is_file())
    images = [p for p in inputs if p.suffix.lower() in (".jpg",".jpeg",".png",".webp")]
    csvs = [p for p in inputs if p.suffix.lower() == ".csv"]
    if not 1 <= len(images) <= 40 or len(csvs) > 1:
        cli.error("Select 1–40 photos and at most one CSV")
    if sum(p.stat().st_size for p in images) > 45_000_000:
        cli.error("Split into batches of at most 45 MB")
    register = csvs[0].read_text(encoding="utf-8-sig") if csvs else ""
    reader = Reader(args.mode, args.revision)
    slips = []
    for i, page in enumerate(images, 1):
        data = page.read_bytes()
        mime = mimetypes.guess_type(page.name)[0]
        url = f"data:{mime};base64," + base64.b64encode(data).decode("ascii")
        slips.append(dict(id=page.name, fields=parse(reader.read(data)), image=url))
        print(f"Read {i}/{len(images)}", flush=True)
    with args.out.open("x", encoding="utf-8") as fp:
        json.dump(dict(source=MODEL, mode=args.mode, revision=reader.revision,
                       slips=slips, register=register), fp)


if __name__ == "__main__":
    main()
