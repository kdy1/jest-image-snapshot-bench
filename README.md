# jest-image-snapshot benchmark: pngjs and pixelmatch against @swc/anyformat-image

This repository measures `expect(image).toMatchImageSnapshot()` of
[jest-image-snapshot](https://github.com/americanexpress/jest-image-snapshot)
6.5.2 in two variants:

| Variant     | Directory    | Image code of the pixelmatch path                                                                       |
| ----------- | ------------ | ------------------------------------------------------------------------------------------------------- |
| `stock`     | `stock/`     | The published package: pngjs 3.4.0 (decode, composite, encode) and pixelmatch 5.3.0 (compare)            |
| `anyformat` | `anyformat/` | The same package with [a patch](anyformat/patches/jest-image-snapshot@6.5.2.patch) that uses [`@swc/anyformat-image`](https://www.npmjs.com/package/@swc/anyformat-image) 0.2.0 |

Both variants run the same test files and the same fixtures. The patch must
give the same results as the stock code: the same pass or fail, the same
diff counts and messages, and diff images with the same pixels. The
[correctness suite](#correctness) checks this.

Context: [swc-project/anyformat#62](https://github.com/swc-project/anyformat/issues/62).

The full tables are in [RESULTS.md](RESULTS.md). The raw data is in
[`results/2026-12-05/`](results/2026-12-05/).

## What is measured and why

jest-image-snapshot decodes two PNG files, compares their pixels, and, on a
failure, builds a composite image (baseline, diff, received) and encodes it
as a PNG file. In the stock package, all of this is JavaScript. The
benchmark measures how much time a test suite saves when this work moves to
native code, and where the remaining time goes.

There are four kinds of measurement:

1. **End-to-end**: a whole Jest run of 64 assertions, timed from the outside,
   for each scenario and mode. This is what a user sees.
2. **Micro**: the diff functions of jest-image-snapshot, called directly in
   plain Node.js, without Jest. This removes the cost of Jest.
3. **Stages**: the time of each step (decode, compare, composite, encode) in
   plain Node.js.
4. **Probes**: the cost of one child process, and the cost of running pngjs
   and pixelmatch inside a Jest `vm` context.

### Scenarios

Each scenario has one assertion for each of the 64 fixtures.

| Scenario          | Received image                                   | Result | What it measures                                      |
| ----------------- | ------------------------------------------------ | ------ | ----------------------------------------------------- |
| `match`           | The same bytes as the baseline                   | pass   | A deterministic screenshot. See the [caveat](#caveats). |
| `match-reencoded` | The same pixels as the baseline, other PNG bytes | pass   | A real decode and compare on the pass path            |
| `mismatch`        | A slightly different page                        | fail   | The failure path: compare, composite, encode, write   |

### Modes

| Mode        | jest-image-snapshot option        | Where the image work runs                                                          |
| ----------- | --------------------------------- | ---------------------------------------------------------------------------------- |
| `child`     | `runInProcess: false` (default)   | A new Node.js process (`diff-process.js`, `spawnSync`) for each assertion          |
| `inprocess` | `runInProcess: true`              | The Jest worker, inside the `vm` context of the test                                |

### Fixtures

`scripts/fixtures.sh` generates the fixtures with headless Chromium
(Playwright 1.65.2). The pages are synthetic and deterministic
([`fixtures/capture/pages.js`](fixtures/capture/pages.js)): canvas "photos",
text, SVG charts, gradients, and tables.

| Kind      | Cases | Size                          | PNG size (RGB, 8 bits) |
| --------- | ----- | ----------------------------- | ---------------------- |
| component | 32    | 400 x 300                     | about 32 KB            |
| viewport  | 24    | 1280 x 720                    | about 200 KB           |
| fullpage  | 8     | 1920 x 3204 to 3332           | about 2.1 MB           |

- `fixtures/base/`: the screenshots. `fixtures/snapshots/` has the
  baselines, which are byte-identical copies (jest-image-snapshot writes the
  received bytes as a new snapshot).
- `fixtures/changed/`: the same page with one small change: a changed word, a
  primary color +6 in red, a block moved by 1 px, or one more shape in a
  canvas photo. Four cases grow the page, so the sizes differ: `component-05`
  and `fullpage-03` set `allowSizeMismatch: true`, `component-13` and
  `fullpage-06` fail on the size.
- `fixtures/reencoded/`: the pixels of `base/`, encoded again with pngjs (zlib
  level 6, adaptive filter).

The fixtures are about 87 MB, so they are not in the repository.
[`fixtures/checksums.txt`](fixtures/checksums.txt) has the SHA-256 of the
files that produced the published results. The pixels depend on the
installed fonts (the pages ask for Liberation, Noto, and DejaVu fonts) and on
the Chromium build, so your files can differ. The benchmark does not need
the same bytes, but the diff counts and sizes then differ a little.

## The patch

[`anyformat/patches/jest-image-snapshot@6.5.2.patch`](anyformat/patches/jest-image-snapshot@6.5.2.patch)
changes only `src/diff-snapshot.js`. pnpm applies it through
`patchedDependencies`.

- The top-level `require` of `pixelmatch`, `pngjs`, `glur`, and `ssim.js` is
  removed. A lazy `legacy()` loads them for the code that still needs them.
- `comparisonMethod: 'ssim'` and `blur > 0` call the original function,
  unchanged. They are out of scope.
- The pixelmatch path:
  1. `readImageInfoSync` reads the two headers to find a size mismatch.
  2. If the two files are byte-identical (`Buffer.compare`), the diff count
     is 0, with no decode and no compare. **The stock code does not have this
     shortcut.** Byte-identical files always have identical pixels, so the
     result is the same.
  3. Otherwise, `compareImagesSync` decodes the two files in parallel and
     compares them with `algorithm: 'pixelmatch6'`, which gives the results
     of pixelmatch 5.3.0. The flow (`JIS_ANYFORMAT_FLOW`) decides what the
     call returns. See [the failure path](#the-failure-path-one-call-or-two-call).
  4. A size mismatch decodes both files, aligns them as the stock code does,
     and compares the raw images with `diff: 'raw'`.
  5. On a failure, the composite is built with row copies in a `Buffer`, then
     `encodeSync(composite, { format: 'png', filter: 'paeth', compression })`.
- Decode options: `formats: ['png']` and `orientation: 'ignore'`, because
  pngjs reads only PNG and ignores EXIF orientation.
- `runDiffImageToSnapshot` and `diff-process.js` are unchanged.

`@swc/anyformat-image` is a dependency of the `anyformat/` project, not of
jest-image-snapshot. The patched file finds it because Node.js and Jest look
in `anyformat/node_modules` when they walk up from the pnpm virtual store.

### Environment variables of the patch

| Variable                        | Default      | Values                                         |
| ------------------------------- | ------------ | ---------------------------------------------- |
| `JIS_ANYFORMAT_FLOW`            | `two-call`   | `one-call`, `two-call`                          |
| `JIS_ANYFORMAT_PNG_COMPRESSION` | `fast`       | `none`, `fastest`, `fast`, `balanced`, `high`  |

### The failure path: one-call or two-call

A failure needs the decoded pixels of both images and the diff image for the
composite. There are two ways to get them
([swc-project/anyformat#64](https://github.com/swc-project/anyformat/issues/64)):

- `two-call` (the default): the first `compareImagesSync` call returns only
  the diff count. On a failure, the patch decodes both files again with
  `decodeSync` and compares the raw images again with `diff: 'raw'`. A
  failure decodes and compares twice.
- `one-call`: the first call also sets `diff: 'raw'` and `decoded: true` (new
  in 0.2.0), so it returns `diffImage`, `decodedA`, and `decodedB`. A failure
  does no extra work. But every call pays for the diff image and for the two
  decoded images, also when the assertion passes.

With `decoded: true`, `compareImagesSync` does not use its native shortcut
for byte-identical files. The patch does the same check in JavaScript
(`Buffer.compare`) before the call, in both flows, so `match` takes no
decode and no compare in both flows.

`scripts/e2e.sh flow` measured both flows in the same session (seconds for
64 assertions, mean of 10 runs after 2 warm-up runs, interleaved):

| Workers | Scenario          | Mode      | one-call | two-call | one-call change |
| ------- | ----------------- | --------- | -------- | -------- | --------------- |
| 8       | match             | child     | 0.538    | 0.539    | 0%              |
| 8       | match             | inprocess | 0.330    | 0.330    | 0%              |
| 8       | match-reencoded   | child     | 0.671    | 0.623    | +8% (slower)    |
| 8       | match-reencoded   | inprocess | 0.450    | 0.397    | +13% (slower)   |
| 8       | mismatch          | child     | 0.980    | 1.084    | -10% (faster)   |
| 8       | mismatch          | inprocess | 0.702    | 0.795    | -12% (faster)   |
| 1       | match-reencoded   | child     | 2.833    | 2.542    | +11% (slower)   |
| 1       | match-reencoded   | inprocess | 0.832    | 0.743    | +12% (slower)   |
| 1       | mismatch          | child     | 4.953    | 5.480    | -10% (faster)   |
| 1       | mismatch          | inprocess | 2.548    | 3.057    | -17% (faster)   |

So yes, passing assertions get slower with the extra outputs.
`bench/compare-outputs.js` (part of `scripts/stages.sh`) times the same call
on the 8 re-encoded full pages: 182 ms with no extra output, 222 ms with
`diff: 'raw'`, 232 ms with `decoded: true`, and 274 ms with both (+51%;
+63% with `RAYON_NUM_THREADS=1`). The diff image is computed for every pixel,
and the three images (about 25 MB each for a full page) are allocated and
handed to JavaScript.

With 1 worker, one-call adds 1.4 ms (in process) or 4.5 ms (child) to each
passing assertion that is not byte-identical, and saves 8 ms on each failing
assertion. It is faster only when more than about 15% (in process) or 35%
(child) of those assertions fail. A test suite that is used in CI passes
almost all of its assertions, so **`two-call` is the default**.
`JIS_ANYFORMAT_FLOW=one-call` selects the other flow. A native option that
makes the diff image and the decoded pixels only when the diff count is above
a limit would remove this trade-off.

### Diff PNG compression

The stock code writes the composite with pngjs: zlib level 9 with the
`Z_RLE` strategy and the Paeth filter. The patch uses
`compression: 'fast'` with the Paeth filter
([swc-project/anyformat#65](https://github.com/swc-project/anyformat/issues/65)).
See [the compression results](#diff-png-compression-1).

## How to run

Requirements: Linux or macOS, Node.js 24, pnpm 12 (`corepack enable` gives
the version in `packageManager`), and the fonts of the
[fixtures](#fixtures). The results were measured on Linux.

```sh
git clone https://github.com/kdy1/jest-image-snapshot-bench
cd jest-image-snapshot-bench
for d in stock anyformat fixtures/capture; do (cd "$d" && pnpm install --frozen-lockfile); done
(cd fixtures/capture && pnpm exec playwright install --only-shell chromium)
scripts/fixtures.sh
```

Each command below runs one series. Raw results go to `RESULTS_DIR`
(default `results/local/`, which git ignores). Run them on an idle machine,
one at a time.

| Purpose                                   | Command                                   | Time (about) |
| ----------------------------------------- | ----------------------------------------- | ------------ |
| Environment (CPU, OS, versions)           | `scripts/env.sh`                          | 1 s          |
| Correctness suite                         | `scripts/verify.sh`                       | 8 min        |
| E2E, 8 workers, both modes                | `scripts/e2e.sh workers8`                 | 20 min       |
| E2E, 1 worker, both modes                 | `scripts/e2e.sh workers1`                 | 30 min       |
| E2E, 1 worker, stock mismatch inprocess   | `scripts/e2e.sh workers1-slow`            | 30 min       |
| E2E, one-call against two-call            | `scripts/e2e.sh flow`                     | 7 min        |
| E2E, diff PNG compression, 8 workers      | `scripts/e2e.sh compression`              | 3 min        |
| E2E, diff PNG compression, 1 worker       | `scripts/e2e.sh compression-w1`           | 9 min        |
| Micro, with and without `RAYON_NUM_THREADS=1` | `scripts/micro.sh`                    | 15 min       |
| Stage timings                             | `scripts/stages.sh`                       | 5 min        |
| Child-process cost                        | `scripts/child-cost.sh`                   | 1 min        |
| `vm` probe                                | `scripts/vm-probe.sh`                     | 2 min        |
| Aggregate into `RESULTS.md`               | `scripts/aggregate.sh`                    | 1 s          |
| All of the above, in order                | `scripts/all.sh`                          | 2.5 h        |

`scripts/aggregate.sh` writes `RESULTS.md` at the repository root, so it
replaces the published file. Give it another path to keep the published one:
`scripts/aggregate.sh my-results.md`.

Smoke run: `WARMUP=0 RUNS=1` for `e2e.sh`, `PASSES=1 WARMUP_PASSES=0` for
`micro.sh` and `stages.sh`, `ROUNDS=2 WARMUP=0` for `child-cost.sh`, and
`REPS=1` for `vm-probe.sh`.

To run one variant once, without a timer:

```sh
./run.sh jest stock mismatch child          # Jest, 64 assertions
./run.sh jest anyformat match-reencoded inprocess
./run.sh micro anyformat mismatch inprocess --passes 1   # direct calls, no Jest
```

`run.sh jest` exits with 0 when all 64 tests pass. In `mismatch`, each test
expects the matcher to throw, so a passing run has 64 failing assertions.

### Harness settings that apply to both variants

- **Fixed Jest workers.** Jest 30 runs all test files in the main process
  when its timing cache says that every file took less than 1 s. Without a
  fix, the fast anyformat runs went in band and the stock runs used workers,
  so the result depended on the cache. `run.sh` sets
  `--maxWorkers=$BENCH_JEST_WORKERS` (default 8, one for each test file) and
  `--workerIdleMemoryLimit=64GB`, which turns the heuristic off.
- **256 MiB child buffer.** In `child` mode, the child returns the result,
  with the base64 diff image, through a pipe. The default
  `maxChildProcessBufferSizeInBytes` (10 MB) is too small for the full-page
  diffs: `spawnSync` fails with `ENOBUFS` in both variants. The setup sets
  256 MiB for both.

Other settings: `--ci`, `customSnapshotsDir: fixtures/snapshots`,
`noColors: true`, and diff images in `out/<variant>/<scenario>-<mode>/diff/`.

| Variable                    | Effect                                                                     |
| --------------------------- | -------------------------------------------------------------------------- |
| `BENCH_JEST_WORKERS=N`      | The number of Jest workers (default 8)                                     |
| `BENCH_JEST_SCHEDULE=inband` | `--runInBand` in place of workers                                         |
| `RAYON_NUM_THREADS=N`       | The compare threads of anyformat in each process (default: one per CPU thread) |
| `BENCH_RECORD=file`         | Correctness only: append each assertion result to a JSONL file             |
| `BENCH_FORBID_LEGACY=1`     | Correctness only: make `pngjs`, `pixelmatch`, `glur`, and `ssim.js` throw in the Jest registry |

## Results

Measured on 2026-12-05 and 2026-12-06 in one session, with the patch
defaults (`two-call`, `fast`) unless a row says otherwise. Another benchmark
ran on the same machine at other times; a lock made sure that only one
series ran at a time, and each round logged the load and the CPU use of the
busiest process (`results/2026-12-05/e2e-*.json`, `rounds`).

### Environment

| Item                 | Value                                                                    |
| -------------------- | ------------------------------------------------------------------------ |
| CPU                  | 13th Gen Intel Core i7-13700F: 16 cores (8 performance, 8 efficient), 24 threads |
| Memory               | 63 GiB                                                                   |
| OS                   | Ubuntu 24.04.5 LTS, x64                                                  |
| Kernel               | 7.0.0-44-generic                                                         |
| CPU frequency        | intel_pstate driver, `powersave` governor, EPP `performance`, turbo on. No CPU pinning. |
| Node.js              | 24.22.1                                                                  |
| pnpm                 | 12.18.0                                                                  |
| Jest                 | 30.5.2                                                                   |
| jest-image-snapshot  | 6.5.2 (stock: pngjs 3.4.0, pixelmatch 5.3.0)                             |
| @swc/anyformat-image | 0.2.0 from npm (`@swc/anyformat-image-linux-x64-gnu` 0.2.0)              |
| Playwright           | 1.65.2, Chromium headless shell 159.0.8154.6 (fixtures only)             |

### End-to-end, 64 assertions

Seconds for one Jest run: mean (median), and the speedup of the means.
Stock and anyformat ran interleaved in the same series, 2 warm-up and 10
measured runs. The spread (sd, min-max) is in [RESULTS.md](RESULTS.md); the
coefficient of variation (sd / mean) is 0.2% to 8.1% for every row.

| Workers | Scenario        | Mode      | Stock            | anyformat       | Speedup |
| ------- | --------------- | --------- | ---------------- | --------------- | ------- |
| 8       | match           | child     | 1.332 (1.318)    | 0.599 (0.594)   | 2.22x   |
| 8       | match-reencoded | child     | 1.356 (1.350)    | 0.724 (0.705)   | 1.87x   |
| 8       | mismatch        | child     | 2.549 (2.545)    | 1.290 (1.303)   | 1.98x   |
| 8       | match           | inprocess | 9.197 (9.205)    | 0.336 (0.333)   | 27.4x   |
| 8       | match-reencoded | inprocess | 9.871 (9.753)    | 0.407 (0.405)   | 24.3x   |
| 8       | mismatch        | inprocess | 65.522 (65.603)  | 0.820 (0.809)   | 79.9x   |
| 1       | match           | child     | 5.888 (5.894)    | 2.059 (2.055)   | 2.86x   |
| 1       | match-reencoded | child     | 5.904 (5.913)    | 2.556 (2.562)   | 2.31x   |
| 1       | mismatch        | child     | 12.724 (12.728)  | 5.533 (5.526)   | 2.30x   |
| 1       | match           | inprocess | 46.315 (45.504)  | 0.430 (0.431)   | 108x    |
| 1       | match-reencoded | inprocess | 48.991 (48.769)  | 0.747 (0.751)   | 65.6x   |
| 1       | mismatch        | inprocess | 338.158 (338.979) | 3.085 (3.049)  | 110x    |

The last row has 1 warm-up and 4 measured runs (group `workers1-slow`),
because one stock run takes almost 6 minutes.

With `RAYON_NUM_THREADS=1` (one compare thread in each process), anyformat
is 3% to 25% slower than with the default threads; see
[RESULTS.md](RESULTS.md).

### Direct calls without Jest

The sum over the 64 cases of the median time of one call for each case, in
ms. The stock code here runs in plain Node.js, so it does not have the Jest
`vm` penalty.

| Scenario        | Mode      | Stock  | anyformat | Speedup | anyformat, one compare thread | anyformat `one-call` |
| --------------- | --------- | ------ | --------- | ------- | ----------------------------- | -------------------- |
| match           | inprocess | 2175   | 8         | 264x    | -                             | -                    |
| match           | child     | 5431   | 1596      | 3.40x   | -                             | -                    |
| match-reencoded | inprocess | 2209   | 293       | 7.54x   | 508 (4.35x)                   | 425 (5.20x)          |
| match-reencoded | child     | 5388   | 2075      | 2.60x   | 2426 (2.22x)                  | 2392 (2.25x)         |
| mismatch        | inprocess | 7631   | 2457      | 3.11x   | 2958 (2.58x)                  | 1998 (3.82x)         |
| mismatch        | child     | 12225  | 5004      | 2.44x   | 5619 (2.18x)                  | 4455 (2.74x)         |

The `match-reencoded inprocess` row is the cleanest view of decode and
compare: 7.5x with the default threads, 4.4x with one thread.

### Where the time goes (full pages, plain Node.js)

Median ms for the 6 same-size full pages of `mismatch`:

| Step                      | Stock | anyformat `two-call` | anyformat `one-call` |
| ------------------------- | ----- | -------------------- | -------------------- |
| decode (and compare)      | 1183  | 138                  | 197                  |
| decode again              | -     | 267                  | -                    |
| compare with diff image   | -     | 50                   | -                    |
| composite                 | 134   | 135                  | 134                  |
| encode                    | 2466  | 733                  | 733                  |
| other (info, base64, write) | 23  | 13                   | 11                   |
| total                     | 3806  | 1335                 | 1076                 |

The stock "decode (and compare)" row is `PNG.sync.read` of both files plus
pixelmatch. The encode of the diff is the largest step in both variants.

### Diff PNG compression

`mismatch`, `child` mode, seconds for one Jest run (mean of 10 runs after 2
warm-up runs, interleaved), and the total size of the 64 diff files:

| Setting                          | 8 workers | 1 worker | Diff files |
| -------------------------------- | --------- | -------- | ---------- |
| stock (pngjs, level 9, `Z_RLE`)  | 2.592     | 12.685   | 110.4 MB   |
| anyformat `none`                 | 2.264     | 9.736    | 916.0 MB   |
| anyformat `fastest`              | 1.306     | 5.280    | 83.8 MB    |
| anyformat `fast` (default)       | 1.244     | 5.522    | 45.2 MB    |
| anyformat `balanced`             | 1.468     | 6.792    | 37.8 MB    |
| anyformat `high`                 | 3.974     | 20.610   | 36.0 MB    |

With 8 workers, `fast` and `fastest` take the same time (the difference is
within one sd). With 1 worker, `fast` is 4.6% slower than `fastest` in child
mode, because the encode is not hidden behind other work. `fast` makes 46%
smaller diff files, so it stays the default.
`JIS_ANYFORMAT_PNG_COMPRESSION=fastest` gives the fastest failures.

### Child-process cost

In `child` mode, every assertion starts a Node.js process. Without image work
(a 1x1 PNG), one `runDiffImageToSnapshot` takes 27.2 ms for stock and 23.2 ms
for anyformat (median); `node -e 0` takes 14.4 ms. For 64 assertions with 1
worker, this is about 1.5 s of the 2.06 s of anyformat `match child`. So
with free image work, the speedup of `match child` could not be more than
about 4x (5.89 s / 1.48 s).

## Comparison with the earlier numbers

The earlier, private run used a local release build of anyformat (commit
`115f891`, version 0.1.x), the `two-call` flow with the native shortcut for
byte-identical files, and `compression: 'fastest'`. Same machine, same
fixtures (the generator gives byte-identical files), same Jest and Node.js.

| Workers | Scenario        | Mode      | Earlier speedup | Now   | anyformat earlier (s) | anyformat now (s) |
| ------- | --------------- | --------- | --------------- | ----- | --------------------- | ----------------- |
| 8       | match           | child     | 2.25x           | 2.22x | 0.574                 | 0.599             |
| 8       | match-reencoded | child     | 2.03x           | 1.87x | 0.661                 | 0.724             |
| 8       | mismatch        | child     | 2.18x           | 1.98x | 1.202                 | 1.290             |
| 8       | match           | inprocess | 28.0x           | 27.4x | 0.331                 | 0.336             |
| 8       | match-reencoded | inprocess | 24.5x           | 24.3x | 0.405                 | 0.407             |
| 8       | mismatch        | inprocess | 83.9x           | 79.9x | 0.765                 | 0.820             |
| 1       | match           | child     | 3.02x           | 2.86x | 1.941                 | 2.059             |
| 1       | match-reencoded | child     | 2.43x           | 2.31x | 2.410                 | 2.556             |
| 1       | mismatch        | child     | 2.50x           | 2.30x | 5.086                 | 5.533             |
| 1       | match           | inprocess | 108x            | 108x  | 0.432                 | 0.430             |
| 1       | match-reencoded | inprocess | 67.9x           | 65.6x | 0.730                 | 0.747             |
| 1       | mismatch        | inprocess | 125x            | 110x  | 2.725                 | 3.085             |

The stock times did not change (for example 12.724 s against 12.724 s for
`mismatch child` with 1 worker). The differences come from the anyformat
side:

- **Child start-up.** The 0.2.0 package takes longer to load in a new
  process: 18.3 ms against 16.4 ms for `require('@swc/anyformat-image')`,
  and 23.2 ms against 20.4 ms for a 1x1 `runDiffImageToSnapshot`. 0.2.0 also
  loads `@swc/anyformat-utils` and a larger loader. Over 64 children with 1
  worker this is about 0.15 s. With 1 worker, `match child` lost 0.12 s and
  `match-reencoded child` lost 0.15 s, although `match` does no image work.
- **Decode and compare** are about the same: `match-reencoded inprocess`
  changed by 1% to 2%, and the direct calls of that scenario took 293 ms
  against 287 ms.
- **`fast` compression.** It makes the diff files 46% smaller than
  `fastest` (45 MB against 84 MB for the 64 diffs), but its encode takes
  about 1.5 times as long (733 ms against 476 ms for 6 full pages). With 8
  workers this is hidden (`mismatch child`: 1.244 s against 1.306 s in the
  same series). With 1 worker it is not: in the `compression-w1` series,
  `fast` took 0.24 s more than `fastest` in `mismatch child`. With the child
  start-up (0.15 s), this explains the 0.45 s that `mismatch child` lost. It
  also explains most of the 0.36 s that `mismatch inprocess` lost (2.725 s to
  3.085 s).
- **The one-call flow** would have more than made up for this on the
  failure path (`mismatch inprocess` with 1 worker: 2.548 s with
  `one-call` and `fast`, against 2.725 s earlier), but it is not the
  default, for the reasons in
  [the failure path](#the-failure-path-one-call-or-two-call).
- The **JavaScript byte-identical shortcut** costs the same as the native
  one did: `match` did not change in process.

## Caveats

- **`match` is not a decode-and-compare result.** The received file and the
  baseline are byte-identical, so the patch skips the decode and the compare
  (`Buffer.compare`). The stock code has no such shortcut, so the speedup of
  `match` (up to 264x in the direct calls) measures the shortcut. A
  deterministic screenshot pipeline does get this result, but use
  `match-reencoded` for the cost of a real decode and compare.
- **The in-process gains mostly measure a Jest `vm` penalty.** Jest runs each
  test file in a `vm` context. In that context, each lookup of a global
  variable (for example `Math` in a hot loop of pngjs or pixelmatch) goes
  through the interceptors of the context's global object, which is much
  slower than in plain Node.js. `scripts/vm-probe.sh` shows this with the
  same work on one full page: a loop with `Math.abs` takes 13.9 ms in plain
  Node.js, 1680 ms in a `vm` context, and 2340 ms in a Jest test; pngjs
  `read` takes 96 ms, 965 ms, and 1300 ms; pngjs `write` takes 105 ms,
  5426 ms, and 7540 ms. When `Math` is a local variable of the module
  (`vm-proxy-localmath`), or when the context has an ordinary global object
  (`vm-dontcontextify`), the penalty goes away (14 ms). Jest's
  `globalsCleanup` option has no effect. The native code of anyformat does
  not look up JavaScript globals, so it does not pay this penalty. The stock
  code in `child` mode runs in plain Node.js and does not pay it either.
  Without Jest, the speedup is 3.1x to 7.5x (direct calls, in process), not
  24x to 110x.
- **The child-process cost caps the child-mode gain.** See
  [child-process cost](#child-process-cost).
- **The diff encoders differ.** The diff images have the same pixels, but
  other bytes and other sizes: stock writes 110 MB for the 64 diffs, the
  patch 45 MB with `fast`. The encode is the largest step of a failure, so
  the `mismatch` results depend on the compression level.
- **Thread oversubscription.** Each anyformat process has its own thread pool
  with one thread per CPU thread (24 here). With 8 Jest workers, up to 8
  pools run at the same time, and in `child` mode every child starts a new
  pool. The stock code uses one thread per process. `RAYON_NUM_THREADS=1`
  removes the extra threads; anyformat is then 3% to 25% slower end to end,
  and still faster than stock in every row.
- **Series are not comparable with each other.** Absolute times differ
  between series by up to about 20%. For example, anyformat `mismatch child`
  with 8 workers and the two-call flow took 1.084 s in the `flow` series and
  1.290 s in the `workers8` series, where it runs between long stock runs.
  The cause was not investigated. Compare only rows of the same series.
- **One machine.** The results are from one Linux desktop CPU with hybrid
  cores, the `powersave` governor (EPP `performance`), and turbo on. Other
  machines give other numbers.

## Correctness

`scripts/verify.sh` passed for the published results
([verify.log](results/2026-12-05/verify.log)):

- **Static.** In the patched `diff-snapshot.js`, the only `require` calls of
  pngjs, pixelmatch, glur, and ssim.js are in `legacy()`.
- **Decode.** `decodeSync` gives the same width, height, and RGBA bytes as
  pngjs 3.4.0 `PNG.sync.read` for all 256 PNG files.
- **Results, direct calls, both flows.** For each case, both variants give the
  same `pass`, `diffSize`, `diffRatio`, `diffPixelCount`, and
  `imageDimensions`: the three scenarios in both modes, and in process on the
  mismatch cases with `threshold: 0.1`, `includeAA`, `diffMask`, other colors
  and `alpha`, `onlyDiff`, `diffDirection: 'vertical'`, a percent threshold, a
  pixel threshold, `storeReceivedOnFailure`, and the SSIM and blur paths.
- **Diff images.** For every failing case, the diff file and `imgSrcString`
  of the two variants decode to identical pixels (660 diff images for each
  flow).
- **Jest.** Both variants give the same pass/fail and the same failure
  message (with `diffRatio * 100` and `diffPixelCount`, or the two sizes)
  for all 64 assertions of each scenario and mode.
- **No pngjs or pixelmatch.** The anyformat variant passes every scenario in
  both modes with a guard that makes every `require` of pngjs, pixelmatch,
  glur, or ssim.js throw: `moduleNameMapper` in Jest and a `--require`
  preload in `NODE_OPTIONS`, which also covers the `diff-process.js`
  children. The direct calls pass with the preload too. Control: the stock
  variant fails with the same guard (16 guard errors in each mode).

## Repository layout

| Path                     | Content                                                              |
| ------------------------ | -------------------------------------------------------------------- |
| `stock/`, `anyformat/`   | The two pnpm projects (lock file, Jest config, setup)                |
| `anyformat/patches/`     | The patch of jest-image-snapshot 6.5.2                               |
| `tests/`                 | The 24 shared test files (3 scenarios x 8 shards) and the shared setup |
| `fixtures/`              | The fixture generator (`capture/`, `make-reencoded.js`) and checksums |
| `bench/`                 | The runners and probes                                               |
| `verify/`                | The correctness checks                                               |
| `scripts/`               | One script for each series                                           |
| `results/2026-12-05/`    | The raw results of the published run (no diff images)                |
| `RESULTS.md`             | All tables, made by `scripts/aggregate.sh`                           |
| `run.sh`                 | Runs one variant, scenario, and mode once                            |
| `out/`                   | Diff images and scratch files (git ignores it)                       |

## License

MIT. See [LICENSE](LICENSE). jest-image-snapshot is Apache-2.0; the patch
in `anyformat/patches/` modifies its file `src/diff-snapshot.js`.
