# @all-the.rest/astro-image-cdn

An Astro integration that creates content-addressed image variants in a persistent directory and wires those variants into Astro's native `Image`, `Picture`, and `getImage()` APIs.

Unlike Astro's built-in local service, generated variants are **not written to `dist/`**. They and the incremental cache remain in directories outside the site build output, so rebuilding the site does not throw away image work.

## Install

```sh
pnpm add @all-the.rest/astro-image-cdn
```

Sharp is included as a runtime dependency. Astro 7.4 or newer is required; the integration is verified with Astro 7.4.1.

## Configure

```js
// astro.config.mjs
import { defineConfig } from "astro/config";
import astroImageCdn from "@all-the.rest/astro-image-cdn";

export default defineConfig({
  integrations: [
    astroImageCdn({
      baseUrl: "https://images.example.com",
    }),
  ],
});
```

By default, the integration accepts imported local images from `src/`, writes generated image variants to `.imagedist/`, and stores the manifest and warm-cache state privately in `.astro-image-cdn/`. It processes only local images actually requested through Astro's `Image`, `Picture`, or `getImage()` APIs; it does not pre-scan or transform unrelated source images. Requested entries are merged into the private manifest/cache without dropping unrelated entries. The package does not create a public manifest. If a pre-existing `manifest.json` is found in the output directory while processing a requested image, it is left untouched and a warning explains how to inspect and manually move or remove it before publishing. The manifest contains source paths and hashes, so it belongs outside public output. The output and cache directories must be disjoint and are checked against Astro's resolved `outDir` and all canonicalized source roots.

Use Astro's native assets imports and components as usual:

```astro
---
import { Image, Picture, getImage } from "astro:assets";
import photo from "../assets/photo.jpg";

const socialImage = await getImage({ src: photo, width: 1200, format: "webp" });
---

<Image src={photo} widths={[256, 640, 1200]} format="webp" alt="A landscape" />
<Picture src={photo} widths={[256, 640, 1200]} formats={["avif", "webp"]} alt="A landscape" />
<meta property="og:image" content={socialImage.src} />
```

In production builds, `Image`, `Picture`, and `getImage()` generate absolute URLs under `baseUrl`. In `astro dev`, requested variants are served directly from `outputDir` at `/_astro-image-cdn/`; the URL is local and does not require a CDN upload. The integration does not upload assets, configure a CDN, deploy, or modify hosting configuration. Production output must be made available at the corresponding `baseUrl` by the site's separate publishing process.

### Optional `CdnImage` component

Native `<Picture>` remains the default and is the best choice when you want Astro's responsive layout/style features and per-image control. For sites rendering images by slug/content, or that want CDN-correct markup without maintaining their own glue, the package also exports an opt-in component:

```astro
---
import CdnImage from "@all-the.rest/astro-image-cdn/CdnImage";
import photo from "../assets/photo.jpg";
---

<CdnImage src={photo} alt="A landscape" sizes="(max-width: 600px) 100vw, 50vw" />
```

Its props are `src` (an imported local image via Astro assets), `alt`, optional `sizes`, optional `pictureClass`, and the official `<img>` attributes typed via Astro's `HTMLAttributes<"img">`. Those attributes — `class`, `loading`, `decoding`, `fetchpriority`, `title`, `data-*`, `aria-*` — and any other unknown prop are forwarded to the rendered `<img>` only, while `pictureClass` goes to the `<picture>` wrapper — for example `class="contents"` so a grid or overlay layout can position the wrapper. `src`, `srcset`, `width`, `height` and inline `style` stay reserved for the pipeline, and the component props `alt`, `sizes` and `pictureClass` are never forwarded from the caller. This lets a site-specific wrapper pass layout classes or lightbox/EXIF metadata without reimplementing the responsive markup:

```astro
<CdnImage src={photo} alt="A landscape" sizes="100vw" pictureClass="contents" class="w-full"
  loading="eager" data-pswp-width={1200} data-pswp-height={800} />
```

There are no per-image width, format, quality, effort, or `baseUrl` props. Widths, formats and their order, quality, encoder efforts, `baseUrl`, and the dev/build URL mapping all come from the integration configuration. Pipeline prop names (`widths`, `formats`, `quality`, `webpEffort`, `avifEffort`, `baseUrl`, `baseUrlGroups`) and the reserved attributes `src`, `srcSet`, `width`, `height`, `style`, `alt`, `sizes` and `pictureClass` are ignored when a caller passes them — case-insensitively — even though the component's `[key: string]: unknown` index signature accepts them at the type level. The component emits no styles and renders only `<picture>` with one `<source>` per configured format (AVIF then WebP by default) followed by an `<img>` fallback in the last configured format. Project-relative string paths are not supported because Astro's public image APIs require imports; import the image instead. The integration must be active (not `devOnly` during a build).

For a locally linked package that should affect development only, set `devOnly: true`:

```js
astroImageCdn({
  devOnly: true,
})
```

With this option, `astro dev` installs the image service and local asset route, while `astro build`, preview, and sync leave Astro's configured image service unchanged and do not invoke this package's image processor.

### Multiple CDN origins

When variants are spread across several hosts, map variant-path prefixes to origins with `baseUrlGroups`. A variant path starts with the two hex characters of its content-addressed hash directory, so a prefix such as `"a"` covers every `a0`–`af` directory while `"a0"` narrows it to one:

```js
astroImageCdn({
  baseUrl: "https://images.example.com",
  baseUrlGroups: [
    { prefixes: ["a"], baseUrl: "https://a.images.example.com" },
    { prefixes: ["a0", "a1"], baseUrl: "https://a01.images.example.com" },
  ],
});
```

`/a0/<hash>_256.webp` is then served from `https://a01.images.example.com/a0/<hash>_256.webp` because the longest matching prefix wins, `/a2/...` from `https://a.images.example.com`, and `/b1/...` from the fallback `baseUrl`. The mapping is plain JSON-serializable data (strings and arrays, no functions), so it survives Astro's image service config serialization. Every group `baseUrl` is validated like the top-level one, and each group needs at least one non-empty prefix; prefixes must be unique across groups and the group list must not be empty. Development serves all variants locally and ignores the groups.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `baseUrl` | required unless `devOnly: true` | Public HTTP(S) CDN origin and optional path prefix; the fallback origin for variants that match no group. Usernames and passwords are rejected. It is not used by the local dev asset route. |
| `baseUrlGroups` | none | Additional origins selected by the variant path's leading prefix, as `[{ prefixes: ["a0", "a1"], baseUrl: "https://a.example.com" }]`. The longest matching prefix wins. Every group `baseUrl` is validated like `baseUrl`; prefixes must be non-empty and unique across groups. |
| `sources` | `["src"]` | Project-root-relative directories from which imported local images may be requested. No startup pre-scan is performed. |
| `outputDir` | `".imagedist"` | Persistent generated variants, relative to the project root. |
| `cacheDir` | `".astro-image-cdn"` | Private manifest and incremental fingerprints, relative to the project root. |
| `widths` | `[256, 640, 828, 1080, 1200, 1920, 2048]` | Requested widths. Values above the source width are omitted. |
| `formats` | `["avif", "webp"]` | Output encodings generated for every selected width. Supported: `avif`, `webp`, `jpeg`, `png`. |
| `quality` | `75` | Sharp encoder quality from 1 to 100. |
| `webpEffort` | `4` | Build-wide Sharp WebP encoder effort, an integer from 0 (fastest) to 6 (slowest). |
| `avifEffort` | `4` | Build-wide Sharp AVIF encoder effort, an integer from 0 (fastest) to 9 (slowest). |
| `includeSourceFormat` | `true` | Also generate each supported source-native format. Set `false` for only the formats listed in `formats`. |
| `includeNativeWidth` | `true` | Also generate the source's native width when it is not already in `widths`. |
| `autoRotate` | `true` | Apply EXIF orientation before resizing. Set `false` to preserve the source's stored pixel orientation and dimensions. |
| `verification` | `"stat"` | Warm-cache verification strategy. `"stat"` trusts recorded size and mtime and avoids reading unchanged sources and outputs. `"digest"` re-hashes every source and output on every run. |
| `concurrency` | `4` | Maximum number of source images processed at once. |
| `devOnly` | `false` | Install the integration only for `astro dev`; other Astro commands retain their configured image service. |

`webpEffort` and `avifEffort` are build-wide encoder settings available to both `astroImageCdn()` and the standalone `processImages()` API. They apply to every generated output of that format and are not per-image Astro request settings. The defaults match Sharp's defaults (4); omitting either option therefore preserves the existing encoder behavior. Invalid or out-of-range values are rejected before image processing or persistent output/cache changes.

Configured formats are generated alongside the source's native raster format when `includeSourceFormat` is enabled (the default). With it disabled, only `formats` are generated. Astro 7.4's default output for raster images is WebP, independent of the order in `formats`; include `webp` or request a configured format explicitly. If the default or an explicit format is unavailable, the service reports which format needs to be added. `widths` are emitted only when they are no wider than the source. The native width is additionally emitted only when `includeNativeWidth` is enabled; if it is already listed in `widths`, it is naturally generated once. For a requested width between generated sizes, the service selects the next available variant, capped at the source's native width.

Animated or multi-page sources are rejected rather than silently flattened to a still frame, including GIF, WebP, AVIF sequences, and multi-page TIFF. Convert them to a static image or exclude them from the configured source directories.

SVG sources are copied through unchanged by default. The integration honors Astro's `image.dangerouslyProcessSVG` setting before rasterizing SVGs. Standalone `processImages()` calls also default to safe pass-through and require `dangerouslyProcessSVG: true` to create raster variants; only enable it for trusted SVG sources.

The generated transform is aspect-preserving. Per-image crops (a requested width/height ratio different from the source), `background` flattening, unsupported `fit` modes, and a per-image `quality` that differs from the integration setting are rejected instead of silently returning the wrong pixels. Use a pre-cropped source for alternate aspect ratios.

Image identity is the project-relative file path; no frontmatter, YAML sidecars, slugs, EXIF metadata, or generated content metadata are read. Imported local images inside `sources` are optimized. Astro's SVG component wrapper can omit its private filesystem path, so those SVG imports are resolved by basename and require a unique filename within `sources`. String/remote image sources are passed through as-is and are not optimized.

## Persistence and cache behavior

- `sourceHash` is the full lowercase SHA-256 of the original source bytes only; it does not change when transform settings change. A separate transform fingerprint is the SHA-256 of that source identity plus the effective transform policy (widths, formats, quality, encoder effort, orientation/SVG settings), the transform implementation version, and the Sharp/libvips versions.
- Variant filenames include that fingerprint, width, and format. Each manifest variant stores a SHA-256 digest plus the file's size and nanosecond mtime when it was written; the source cache records the source's size and mtime too. Warm-cache reuse rejects symlinks and non-files.
- With the default `verification: "stat"`, a warm run compares those recorded size/mtime values. Unchanged sources and variants are not opened or hashed at all; only changed or unrecorded files fall back to SHA-256 and Sharp metadata validation. With `verification: "digest"`, every source and variant is re-read and re-hashed on every run. Content changes that preserve both size and mtime are only detected in `"digest"` mode.
- Each manifest is checked against the complete set of variants expected for its source and current options, so empty or partial entries trigger repair rather than a false cache hit.
- The private cache and manifest are updated atomically and only when their contents change. Concurrent native image requests are deduplicated and batched per event-loop turn; batches are serialized through one writer queue, while the configured concurrency controls processing within each batch. A pre-existing `manifest.json` in `outputDir` is detected, reported in the processing result, and warned about when an Astro-requested image or standalone bulk run processes images; it is never modified. Verify its ownership, then manually move it outside public output or remove it before publishing. A filesystem lock allows only one process to write a given output/cache pair; overlapping processes fail with the lock path instead of racing. If a process is interrupted, verify it has stopped and remove any leftover `.astro-image-cdn.lock` file before retrying; the next run can rebuild missing variants.
- Warm runs skip Sharp transformations when the fingerprint and every expected output still match. They also skip source reads when the recorded source stat still matches.
- Old content-addressed files are intentionally retained. Request-driven Astro processing preserves unrelated manifest entries; an explicit standalone `processImages()` run reconciles the manifest with the files found under its source directories. Neither mode deletes historical output files; use `pruneImages()` when reclaiming that space is intended.
- Astro's `dist/` remains Astro-owned; this package does not copy into, clean, or deploy it.

### Adopting existing variants

Migration scripts can use `adoptImageVariants()` to copy already-encoded files into the package's current fingerprint-based paths without running Sharp's encoders. Pass the current processor options and only technical source/output information; the helper does not read application metadata, YAML, or slugs:

```js
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { adoptImageVariants } from "@all-the.rest/astro-image-cdn";

const sourcePath = "src/images/photo.jpg";
const sourceHash = createHash("sha256").update(await readFile(sourcePath)).digest("hex");
await adoptImageVariants({
  rootDir: process.cwd(),
  widths: [256, 640, 828, 1080, 1200, 1920, 2048],
  formats: ["webp"],
  includeSourceFormat: false,
  includeNativeWidth: false,
  autoRotate: false,
}, {
  sourcePath,
  sourceHash,
  variants: [
    { path: ".legacy-images/photo_256.webp", width: 256, format: "webp" },
    { path: ".legacy-images/photo_640.webp", width: 640, format: "webp" },
  ],
});
```

The helper verifies the current source hash and each required output's actual format and dimensions before writing. It requires the complete variant set implied by the options; extras (such as legacy native-width files) are ignored. Outputs are atomically written under `outputDir`, and the private manifest/cache are updated only after validation. Under the default `verification: "stat"`, a repeated call whose targets and manifest already match returns without reading the supplied legacy files or copying bytes; `verification: "digest"` re-validates every supplied variant. Failures leave the prior manifest and existing outputs untouched, and old source variants are never removed. Supply the source hash recorded when the existing outputs were produced so a changed source cannot accidentally adopt stale files.

### Pruning stale variants

Because old variants are retained, `outputDir` keeps growing after style or pipeline changes. `pruneImages()` deletes files under `outputDir` that the private manifest does not reference and removes directories that become empty. It never reads, writes, or deletes sources, and it takes the same writer lock as `processImages()`/the integration, so it refuses to run while a build holds that lock.

```js
import { pruneImages } from "@all-the.rest/astro-image-cdn";

const preview = await pruneImages({
  rootDir: process.cwd(),
  outputDir: ".imagedist",
  cacheDir: ".astro-image-cdn",
  dryRun: true,
});
console.log(preview);

const result = await pruneImages({
  rootDir: process.cwd(),
  outputDir: ".imagedist",
  cacheDir: ".astro-image-cdn",
});
```

Pruning is intended for the point after a successful pipeline run or build has written the manifest and outputs that should be kept, and before publishing `outputDir`. Run it only when the private manifest is current: variants referenced by the manifest are always kept, so a stale manifest can keep stale variants, while a manifest from a different configuration cannot protect variants it does not know about. Start with `dryRun: true` to inspect the counts. The operation is not a substitute for running `processImages()` first.

- The private manifest is mandatory and is the sole authority for what is kept. `pruneImages()` refuses to start when `cacheDir/manifest.json` is missing, malformed, or contains an entry whose variant file is missing, unsafe, symlinked, or outside `outputDir`; refusing is deliberate, so a bad manifest cannot cause an unbounded delete. Referenced variants are checked before anything is deleted.
- An **empty manifest is not a no-op**: when `images` is `{}`, every file under `outputDir` is unreferenced and will be deleted. This can happen after `processImages()` ran against an empty source tree or a `sources` setting that contains no images. Confirm that is intended before pruning.
- `outputDir` must be a dedicated variants directory. It must not equal or contain `rootDir`, and it must not overlap Astro's `publicDir`, any configured `sources` directory, or `cacheDir`. The `rootDir` check applies even when `sources: []`, so a misconfigured absolute `outputDir` cannot prune the project itself.
- Only regular files under `outputDir` are deleted. Symlinks are never followed or unlinked, other special files are left untouched, and the writer lock file at the output root is ignored (a nested file with the same name is ordinary output). Kept files are never modified.
- Empty directories below `outputDir` are removed; `outputDir` itself and `cacheDir` are kept.
- A legacy public `manifest.json` in `outputDir` is reported in `legacyPublicManifestPath` and kept by default. Set `removeLegacyPublicManifest: true` to delete it (it is then included in `removed`/`bytesFreed`). Verify ownership before enabling this, as with the warning emitted during processing.
- `removed` counts deleted variant files, `kept` counts regular files and symlinks left in `outputDir` (the writer lock is not counted), `bytesFreed` sums the deleted files' sizes, and `removedDirectories` counts removed empty directories. With `dryRun: true`, all four report what would happen while nothing is deleted; `legacyPublicManifestRemoved` then means it would be removed.

The writer lock serializes this package's writers, not arbitrary processes. Pruning re-checks each directory and file immediately before descending or unlinking and never follows symlinks, but path-based filesystem APIs cannot make `outputDir` immutable. If another process concurrently renames or replaces entries inside `outputDir`, behavior is outside the guarantee. Run pruning as a build step on a quiescent output directory, or against a snapshot where external mutation cannot occur.

## API

The default export is the Astro integration. Its image processor runs only when a native Astro image API requests an imported local image. The exported `processImages()` API is a separate, explicit bulk operation for standalone build scripts; calling it scans every supported image under `sources`:

```js
import { processImages } from "@all-the.rest/astro-image-cdn";

const result = await processImages({
  rootDir: process.cwd(),
  sources: ["src"],
  outputDir: ".imagedist",
  cacheDir: ".astro-image-cdn",
});
console.log(result);
```

The returned counts distinguish newly processed images from warm-cache reuses. `manifestPath` points into the configured private `cacheDir`; `legacyPublicManifestPath` is set when a pre-existing public manifest was found. This API only generates files and a manifest; it performs no deployment.

The exported `pruneImages()` API complements `processImages()` by reclaiming space from variants the manifest no longer references (see [Pruning stale variants](#pruning-stale-variants)). It accepts the same directory options plus `dryRun` and `removeLegacyPublicManifest`, and returns `removed`, `kept`, `bytesFreed`, `removedDirectories`, `dryRun`, `manifestPath`, `legacyPublicManifestPath`, and `legacyPublicManifestRemoved`. It never deploys and never touches `dist/`.

The standalone processor rejects `outputDir` or `cacheDir` inside Astro's `publicDir`, including symlink aliases. It assumes `rootDir/public` by default; pass `publicDir` when the Astro project customizes that directory. The integration supplies Astro's configured `publicDir` automatically.

## Development and verification

```sh
pnpm install --frozen-lockfile
pnpm check
ratchet check
```

The tests include real Astro static builds using `Image`, `Picture`, and `getImage()`, a real dev-server request served from local output, unrequested-image checks, a repeated warm build, and assertions that optimized variants remain outside `dist/`.

To release, update `package.json`, commit and push the change, then create and push a matching `vMAJOR.MINOR.PATCH` tag. Pushing that tag is the release trigger; `.github/workflows/publish.yml` validates it against `package.json`, runs `pnpm check`, and packs the package in a verification job. A separate publishing job downloads that verified tarball and publishes it with npm Trusted Publishing (GitHub Actions OIDC) and provenance. The npm Trusted Publisher must be configured for this repository and `.github/workflows/publish.yml`. Do not run `pnpm publish` locally: releases go through the tagged GitHub Actions workflow, not a local OTP-based publish.

Version 0.1.0 was bootstrapped manually because npm requires a package to exist before a trusted publisher can be configured ([`npm trust` prerequisites](https://docs.npmjs.com/cli/v12/commands/npm-trust/#prerequisites)). Subsequent version-tag releases use GitHub Actions OIDC and npm provenance, without a long-lived publish token. A new trusted-publisher configuration must complete its first successful publish within two days or it expires.

## Provenance and license

The image-processing behavior was independently reimplemented for this package after reviewing `packages/tools/scripts/process-images.mjs` in [reisinger.pictures](https://github.com/reisinger-pictures/reisinger.pictures). The upstream root `package.json` declares ISC, but that repository contains no root license text and the script has no separate copyright or license header; no source code was copied verbatim. See [NOTICE](NOTICE) and [LICENSE](LICENSE).
