import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/node";
import sharp from "sharp";
import { processImages, processRequestedImages } from "../src/processor.js";

const sourceIds = [0, 1, 2, 3];
const batch = gen.array(gen.int({ min: 0, max: 3 }), { minLength: 1, maxLength: 5 });
const batches = gen.array(batch, { minLength: 1, maxLength: 5 });

// Model the development workflow: sources enter the cache only when requested;
// a final bulk build completes it without re-encoding already warm variants.
propTest("partial preview batches compose into a warm bulk image build", { seed: 20261231, maxRuns: 20 },
  property(batches, async (requests) => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "astro-cdn-batches-"));
    const sourceDir = path.join(rootDir, "src");
    const relative = (id) => `src/image-${id}.png`;
    const options = { rootDir, widths: [8], formats: ["webp"], includeNativeWidth: false, includeSourceFormat: false };
    const state = async () => ({
      images: JSON.parse(await readFile(path.join(rootDir, ".astro-image-cdn", "manifest.json"), "utf8")).images,
      sources: JSON.parse(await readFile(path.join(rootDir, ".astro-image-cdn", "cache.json"), "utf8")).sources,
    });
    const known = new Set();
    const recorded = new Map();
    const observe = async () => {
      const { images, sources } = await state();
      const expected = [...known].map(relative).sort();
      assert.deepEqual(Object.keys(images).sort(), expected);
      assert.deepEqual(Object.keys(sources).sort(), expected);
      for (const id of known) {
        const image = images[relative(id)];
        const cached = sources[relative(id)];
        assert.equal(cached.fingerprint, image.fingerprint);
        assert.equal(image.variants.length, 1);
        const info = await stat(path.join(rootDir, ".imagedist", image.variants[0].file), { bigint: true });
        const value = { image, cached, mtime: info.mtimeNs.toString(), size: info.size.toString() };
        if (recorded.has(id)) assert.deepEqual(value, recorded.get(id), `warm source ${id} changed`);
        else recorded.set(id, value);
      }
    };
    try {
      await mkdir(sourceDir);
      for (const id of sourceIds) {
        await sharp({ create: { width: 16 + id, height: 12 + id, channels: 3, background: { r: 40 + id * 50, g: 100, b: 200 } } })
          .png().toFile(path.join(rootDir, relative(id)));
      }
      for (const ids of requests) {
        const unique = [...new Set(ids)];
        const cold = unique.filter((id) => !known.has(id)).length;
        const result = await processRequestedImages(options, ids.map(relative));
        assert.equal(result.imageCount, unique.length);
        assert.equal(result.processed, cold);
        assert.equal(result.skipped, unique.length - cold);
        for (const id of unique) known.add(id);
        await observe();
      }
      const cold = sourceIds.length - known.size;
      const bulk = await processImages(options);
      assert.equal(bulk.imageCount, sourceIds.length);
      assert.equal(bulk.processed, cold);
      assert.equal(bulk.skipped, sourceIds.length - cold);
      for (const id of sourceIds) known.add(id);
      await observe();
      const warm = await processImages(options);
      assert.equal(warm.processed, 0);
      assert.equal(warm.skipped, sourceIds.length);
      await observe();
    } finally {
      await rm(rootDir, { recursive: true, force: true });
    }
  }).example([[[0, 0, 1], [1, 2], [0]]]),
);
