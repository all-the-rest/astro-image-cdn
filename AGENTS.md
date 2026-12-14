# Project rules

- Use the pinned pnpm for package operations and tests (Node >=22.22.0).
- Keep generated variants (`.imagedist/`) and cache (`.astro-image-cdn/`) separate from sources and Astro output (`dist/`). Warn and preserve any pre-existing output `manifest.json` by default; only `pruneImages({ removeLegacyPublicManifest: true })` explicitly removes it.
- No metadata, YAML, slug, deployment or upload dependencies in the image pipeline.
- For native Astro integration changes run `pnpm check`, including real build tests. `pnpm test:astro` isolates build behavior; `pnpm typecheck` checks declarations.
- Never publish or deploy unless the user explicitly asks.
