"""Measure Patram on the two disjoint evaluation sets. Never train on any split."""
import argparse
import base64
import gc
import hashlib
import json
import math
import platform
import statistics
import time
from pathlib import Path
from decimal import Decimal, ROUND_HALF_UP
from importlib.metadata import version
from patram import BASE, PROMPT, CORD, MODEL, Reader, normalize, parse
from samples_io import ensure_samples

ROOT = Path(__file__).resolve().parent
TARGET = ROOT / "samples" / "target"
CORD_ID = "naver-clova-ix/cord-v2"


def target():
    ensure_samples()
    labels = json.loads((TARGET / "labels.json").read_text())
    items = []
    for row in labels:
        img = (TARGET / (row["id"] + ".jpg")).read_bytes()
        items.append((row["id"], img, row["fields"], row["condition"], row["layout"]))
    assert len(items) == 36 == len({x[1] for x in items}) == len({x[0] for x in items})
    return items


def cord_test(limit, revision):
    from huggingface_hub import HfApi, hf_hub_download
    import pyarrow.parquet as pq
    api = HfApi()
    rev = revision or api.dataset_info(CORD_ID).sha
    names = sorted(n for n in api.list_repo_files(CORD_ID, repo_type="dataset", revision=rev)
                   if n.startswith("data/test-") and n.endswith(".parquet"))
    if not names:
        raise RuntimeError("No CORD-v2 test shard found")
    items, skipped = [], []
    index = 0
    for name in names:
        file = hf_hub_download(CORD_ID, name, repo_type="dataset", revision=rev)
        for batch in pq.ParquetFile(file).iter_batches(batch_size=4, columns=["image", "ground_truth"]):
            for row in batch.to_pylist():
                doc = f"cord-{index:03d}"
                index += 1
                truth = json.loads(row["ground_truth"])["gt_parse"].get("total", {})
                value = truth.get("total_price") if isinstance(truth, dict) else None
                if not isinstance(value, (str, int)) or not str(value).strip():
                    skipped.append(doc)
                    continue
                image = row["image"]["bytes"]
                if not image:
                    raise ValueError(f"No pixels for {doc}")
                items.append((doc, image, {"total_price": str(value)}, "public", "receipt"))
                if len(items) == limit:
                    return items, rev, skipped
    if not items:
        raise RuntimeError("No single labeled CORD totals")
    return items, rev, skipped


def correct(field, answer, truth):
    if field not in answer:
        return False
    pred, gold = normalize(field, answer[field]), normalize(field, truth[field])
    if field == "total_price":
        # Ignore spaces and currency prefix while retaining decimal/grouping punctuation.
        import re
        def printed(s):
            return re.sub(r"^RP\.?", "", "".join((s or "").split()))
        return bool(printed(gold)) and printed(pred) == printed(gold)
    return pred == gold


def reconcile_flag(f):
    try:
        kg, rate, amount = [Decimal(str(f[k])) for k in ("kg", "rate", "amount")]
        if not all(d.is_finite() and d > 0 for d in (kg, rate, amount)):
            return None
        return (kg * rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) != amount
    except (KeyError, ArithmeticError, ValueError):
        return None


def ratio(hits, n):
    return {"correct": hits, "n": n, "pct": round(100*hits/n, 3) if n else None}


def summary(rows, hourly):
    fields = list(rows[0]["hits"])
    n = len(rows)
    times = sorted(row["seconds"] for row in rows)
    elapsed = sum(times)
    def grouped(key):
        result = {}
        for name in sorted({r[key] for r in rows}):
            group = [r for r in rows if r[key] == name]
            result[name] = ratio(sum(sum(r["hits"].values()) for r in group), len(group)*len(fields))
        return result
    report = {
        "pages": n, "per_field": {k: ratio(sum(r["hits"][k] for r in rows), n) for k in fields},
        "micro": ratio(sum(sum(r["hits"].values()) for r in rows), n*len(fields)),
        "all_fields": ratio(sum(all(r["hits"].values()) for r in rows), n),
        "invalid_responses": sum(not r["prediction"] for r in rows),
        "by_condition": grouped("condition"), "by_layout": grouped("layout"),
        "pages_per_minute": round(n*60/elapsed, 4),
        "mean_seconds": round(elapsed/n, 4), "p50_seconds": round(statistics.median(times), 4),
        "p95_seconds": round(times[math.ceil(.95*n)-1], 4),
        "gpu_hours_per_1000": round(elapsed/n*1000/3600, 6),
        "scenario_inr_per_1000": round(hourly*elapsed/n*1000/3600, 2),
        "scenario_inr_per_hour": hourly,
    }
    if "kg" in fields:
        flag = [r for r in rows if r["expected_mismatch"] is True]
        empty = [r["hits"][k] for r in rows for k in r["blank_keys"]]
        report.update(blank_accuracy=ratio(sum(empty), len(empty)),
                      arithmetic_recall=ratio(sum(r["flagged"] is True for r in flag), len(flag)),
                      arithmetic_false_alerts=sum(r["flagged"] is True and
                                                  r["expected_mismatch"] is False for r in rows),
                      arithmetic_abstentions=sum(r["flagged"] is None for r in rows))
    return report


def measure(reader, pages, prompt, hourly, path):
    rows = []
    torch = reader.torch
    torch.cuda.reset_peak_memory_stats()
    with path.open("w", encoding="utf-8") as out:
        for doc, image, truth, condition, layout in pages:
            torch.cuda.synchronize()
            started = time.perf_counter()
            raw = reader.read(image, prompt)
            pred = parse(raw, tuple(truth))
            torch.cuda.synchronize()
            delay = time.perf_counter() - started
            row = dict(id=doc, seconds=delay, condition=condition, layout=layout,
                       sha256=hashlib.sha256(image).hexdigest(), prediction=pred,
                       hits={k: correct(k, pred, truth) for k in truth})
            if "kg" in truth:
                row.update(raw=raw, expected_mismatch=reconcile_flag(truth), flagged=reconcile_flag(pred),
                           blank_keys=[k for k, v in truth.items() if v is None])
            rows.append(row)
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
            out.flush()
            print(f"{doc}  {sum(row['hits'].values())}/{len(truth)}   {delay:.2f}s", flush=True)
    stats = summary(rows, hourly)
    stats["peak_allocated_gib"] = round(torch.cuda.max_memory_allocated()/2**30, 3)
    return stats, rows


def pack(pages, rows, mode, rev, path):
    slips = [{"id": p[0], "image": "data:image/jpeg;base64,"+base64.b64encode(p[1]).decode(),
              "fields": r["prediction"]} for p, r in zip(pages, rows, strict=True)]
    path.write_text(json.dumps({"source": MODEL, "mode": mode, "revision": rev, "slips": slips,
                                "register": (TARGET / "register.csv").read_text()}), encoding="utf-8")


def compare(a, b):
    return {"micro_pp": round(b["micro"]["pct"] - a["micro"]["pct"], 3),
            "per_field_pp": {k: round(b["per_field"][k]["pct"]-v["pct"], 3)
                             for k, v in a["per_field"].items()},
            "ppm_change": round(b["pages_per_minute"]-a["pages_per_minute"], 4)}


def run(args):
    import torch
    if not torch.cuda.is_available():
        raise SystemExit("CUDA required. No synthetic predictions will be substituted.")
    pages = target()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=False)
    public, rev, skipped = cord_test(args.cord, args.cord_revision) if args.cord else ([], None, [])
    report = {"model": MODEL, "batch_size": 1, "gpu": torch.cuda.get_device_name(0),
              "python": platform.python_version(), "cuda": torch.version.cuda,
              "versions": {k: version(k) for k in ("torch", "transformers", "bitsandbytes", "accelerate",
                                                   "torchvision", "pillow", "huggingface_hub", "pyarrow")},
              "cord_revision": rev, "cord_skipped": skipped, "cord_id": CORD_ID,
              "prompts": {"baseline": BASE, "target": PROMPT, "cord": CORD}, "runs": {},
              "note": "Warm batch-one inference plus parsing. Scenario cost excludes idle time, setup and labour."}
    model_rev = args.revision
    for mode in args.modes:
        start = time.perf_counter()
        reader = Reader(mode, model_rev)
        model_rev = reader.revision
        report["revision"] = model_rev
        info = {"load_seconds": round(time.perf_counter()-start, 2),
                "compute_dtype": str(reader.dtype), "quantized_layers": reader.quant_layers}
        report["runs"][mode] = info
        # Disjoint warm-up page. Never use the benchmark answers for warm-up.
        warmup = reader.read((ROOT / "samples/demo/D001.jpg").read_bytes())
        if not parse(warmup):
            print("Warning: warm-up returned no usable JSON. Inspect outputs.", flush=True)
        for name, data, prompt in [("target", pages, PROMPT), ("baseline", pages, BASE),
                                   ("cord", public, CORD)]:
            if not data:
                continue
            print(f"\n{mode} / {name}", flush=True)
            info[name], rows = measure(reader, data, prompt, args.inr_hour, out/f"{mode}-{name}.jsonl")
            if name == "target":
                pack(data, rows, mode, model_rev, out/f"{mode}-desk.json")
            print(json.dumps(info[name], indent=2))
            (out/"report.json").write_text(json.dumps(report, indent=2))
        info["prompt_delta"] = compare(info["baseline"], info["target"])
        del reader
        gc.collect()
        torch.cuda.empty_cache()
    if len(args.modes) > 1:
        ref = args.modes[0]
        report["precision_delta_from_"+ref] = {
            mode: {task: compare(report["runs"][ref][task], report["runs"][mode][task])
                   for task in ["target", "baseline", "cord"] if task in report["runs"][ref]}
            for mode in args.modes[1:]}
    (out/"report.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--modes", nargs="+", choices=["bf16", "int8", "nf4"], default=["int8", "nf4"])
    cli.add_argument("--inr-hour", type=float, required=True, help="Illustrative hourly equivalent, in INR")
    cli.add_argument("--cord", type=int, default=30, help="first N labeled totals in test order, 0 skips")
    cli.add_argument("--revision", help="Hugging Face commit for Patram 1.5")
    cli.add_argument("--cord-revision", help="Hugging Face commit for CORD-v2")
    cli.add_argument("--out", default="results/run")
    args = cli.parse_args()
    if not math.isfinite(args.inr_hour) or args.inr_hour <= 0 or args.cord < 0 or len(set(args.modes)) != len(args.modes):
        cli.error("Use a positive hourly cost, a nonnegative CORD size and distinct modes.")
    run(args)
