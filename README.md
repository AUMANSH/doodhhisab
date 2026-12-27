# DoodhHisab · दूध का हिसाब

**Check the milk slip before settling the register.** A cooperative clerk sees a ₹352.80 delivery recorded as ₹327.80. A second slip has no matching row. A third matches the register, but its own weight and price multiply to a different total. Each deserves a different question.

[Download the offline desk](https://raw.githubusercontent.com/AUMANSH/doodhhisab/main/DoodhHisab.html) · [Watch the 69-second walkthrough](./DoodhHisab-demo.mp4) · [Read the two-page brief](./DoodhHisab-brief.pdf) · [Open the GPU notebook in Colab](https://colab.research.google.com/github/AUMANSH/doodhhisab/blob/main/DoodhHisab.ipynb)

![The bilingual review desk showing a ₹25 register discrepancy on a synthetic slip](desk-preview.png)

## Try it without a GPU

Use Python 3.11 or 3.12. The offline review desk uses the standard library.

```sh
python app.py --export DoodhHisab.html
```

Open the exported page in a browser. Filter **To review**, click a row, enlarge the slip, switch to Hindi and add a note. Export the review before closing. The eight examples have **prefilled synthetic fields**. The standalone desk also imports real inference results through **New batch**. It never calls an external OCR service.

## Read new pages with Patram 1.5

1. Request access to [bharatgenai/Patram1.5-7B](https://huggingface.co/bharatgenai/Patram1.5-7B). The model is gated and uses custom code under Apache 2.0. Review that code before running it. A read-only token must include access to permitted gated models.
2. Use the notebook above with a free CUDA runtime and the Colab secret `HF_TOKEN`. Alternatively set that environment variable privately on a Linux GPU host and install `python -m pip install -r requirements.txt`. The model card recommends at least 20 GB for BF16. Default evaluation uses INT8 and NF4 sequentially to target smaller GPUs. Actual memory use needs verification.
3. For a local GPU web session run `python app.py --mode nf4` and open [the local desk](http://127.0.0.1:8765). For offline review use the batch command below. It reads JPEG, PNG or WebP pages and at most one CSV from the input folder. Choose the resulting JSON in the offline desk.

```sh
python read_batch.py my_slips --mode nf4 --out review.json
```

Use synthetic, public or explicitly permitted samples only. Exclude identity, bank and medical records. The JSON contains images and member IDs, so keep private batches outside the repository. The desk uses in-memory session state. The CSV includes original fields, corrected values, flags and notes. It never edits a payment register.

### Register format

Use one collection centre per batch and one gross amount per member, day and shift. A simple UTF-8 CSV is sufficient. Keep the member code as text to preserve leading zeros.

```csv
member,date,shift,amount
0142,2026-12-16,AM,327.80
0208,2026-12-16,AM,355.60
```

The full template is available in **New batch**. AM and PM are distinct. Fields must be in kilograms and INR per kg. The desk rounds half up to one paisa. It sums absolute register differences only for valid, unique pairs whose printed arithmetic agrees. A repeat may be a legitimate second delivery. A gross amount may differ from a net payment. Missing entries, ambiguous matches and unreadable slips stay with the clerk for review. The desk cannot assess fat-based pricing agreements or verify lab values.

## Reproduce the evaluation

```sh
python evaluate.py --modes int8 nf4 --cord 30 --inr-hour 50 --out results/run01
```

Choose a fresh output directory. The script prints the measurements and writes a JSON report, per-page JSONL and one importable desk JSON for each precision. It resolves one model revision and one CORD revision per run. Pass `--revision` and `--cord-revision` from the report to repeat it. On a compatible larger GPU, add `bf16` as the first mode to compare against full precision. The default delta compares NF4 with INT8. An incomplete run does not establish a precision comparison.

| Check | Design |
| --- | --- |
| Target set | 36 distinct synthetic slips. Three layouts × four visual conditions × three samples. Twelve pages have mixed Hindi and English labels. Three have blank fields and three have planted calculation errors. |
| Field accuracy | Member ID, date, shift, milk type, kg, fat, SNF, rate and printed total. 324 positions. Dates and units are normalized. Leading zeros matter. Invalid JSON and missing keys score as errors. An explicit null can match an absent value. |
| Baseline | A short extraction prompt and a detailed prompt with identical fields on the same images. Greedy decoding with the same token cap. No register data or labels enter either prompt. |
| Public check | First 30 CORD-v2 test receipts with one labelled total in dataset order. Report exact printed total after removing spaces and a currency prefix. No training. Indonesian receipts test total extraction only. |
| Serving | Batch size one, one separate warm-up slip per mode. Synchronized timing includes image decode, preprocessing, generation and parsing. Download and queue time are excluded. The report gives mean, median and p95 latency, pages/minute and peak allocated GPU memory. |
| Compute sensitivity | INR per 1,000 pages = mean seconds per page × 1,000 × assumed hourly INR / 3,600. ₹50/hour is a scenario, with no purchase. A ₹100 compute ceiling per 1,000 pages under that scenario implies at most 7.2 seconds per page. Labour, storage, idle time and network costs are extra. |

### What has been verified

The local checks below pass. With **known labels as input**, the rules classify the 36 target slips as 23 matches, four amount gaps, three missing register entries, three arithmetic errors and three incomplete slips. These counts do not assess recognition. GPU inference, CORD results, serving cost and quantization deltas are awaiting measurement. No field feedback has been collected.

```sh
python samples_io.py
python -m unittest -v
node --test test_checks.cjs
```

The test archive contains only original synthetic pages, labels and registers. To regenerate, install Playwright with Chromium, run `node slips.cjs` and then `python samples_io.py --pack`. Use a font with Devanagari coverage. Rendering varies by platform, so use the included archive for comparisons.

## Sources and scope

- [NDDB village milk procurement guidelines, p. 31](https://www.nddb.coop/sites/default/files/pdfs/guidelines/PIP_Vol_VI_Village_Milk_Procurement_Systems_through_Dairy_Cooperatives.pdf#page=31) describe the printed slip fields.
- [BharatGen Patram 1.5](https://huggingface.co/bharatgenai/Patram1.5-7B) is the sole reader. The weights are downloaded separately.
- [CORD-v2](https://huggingface.co/datasets/naver-clova-ix/cord-v2), Park et al., *CORD: A Consolidated Receipt Dataset for Post-OCR Parsing*, NAVER CLOVA, 2019, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The runner fetches the test shard and normalizes the printed amount for scoring. No CORD images are bundled.
- Built for the [Patram Innovision Hackathon](https://bharatgen.hackerearth.com/), Track 4. Before deployment, test permitted real slips with clerks and measure false alerts, missed mismatches, time spent reviewing and willingness to pay.
