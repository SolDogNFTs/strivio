# Strivio

Media extensions (providers and extractors) for host API v0.2. Each extension is a single ES module bundled from TypeScript, with no runtime dependencies. The host runs it in a sandbox and exposes the `flow` API.

## Layout
- `providers/<name>/`, `extractors/<name>/`: `manifest.json` + `src/index.ts`
- `lib/`: shared helpers
- `types/`: the `flow` API types
- `tests/`: offline tests replaying recorded fixtures
- `tools/`: build, publish

## Develop
Node 24.15 or newer.

```sh
npm ci
npm run typecheck && npm run knip && npm test
npm run build
```

`npm run build` writes `dist/`. `npm run publish-index` signs `dist/index.json` with the Ed25519 key at `$STRIVIO_SIGNING_KEY`.

## License
Apache-2.0. See `LICENSE` and `NOTICE`.
