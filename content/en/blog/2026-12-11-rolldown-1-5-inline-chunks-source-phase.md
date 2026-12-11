---
title: "Rolldown 1.5.0: stable inlineChunks, WebAssembly source phase imports, and pull-based dev HMR"
description: "Rolldown 1.5.0 stabilizes inlineChunks, adds WebAssembly source phase imports, cuts build times up to 20%, and switches dev HMR to pull-based delivery."
date: 2026-12-11
cover: /images/blog/2026-12-11-rolldown-1-5-inline-chunks-source-phase.svg
tags: [rolldown, vite, tooling, performance]
draft: false
---

[Rolldown v1.5.0](https://github.com/rolldown/rolldown/releases/tag/v1.5.0), released on December 10, 2026, promotes chunk inlining to a stable API, implements TC39 source phase imports for WebAssembly and external modules, trims `import defer` overhead, and reduces build times by up to 20% over v1.4.0. It also introduces a breaking shift in dev mode toward pull-based HMR delivery and lazy compilation.

For teams running Rolldown directly or tracking its integration into Vite builds, this release touches both bundle-splitting defaults and plugin/dev-server behavior.

## Stable inlineChunks for request-sensitive graphs

The previous `output.codeSplitting.experimentalInlineCommonChunks` option is now stable as `output.codeSplitting.inlineChunks`, while the experimental name is deprecated. Instead of emitting dozens of tiny shared chunks that force extra network round trips, `inlineChunks` duplicates small common modules directly into the chunks that consume them.

```js
// rolldown.config.js
export default {
  preserveEntrySignatures: 'exports-only', // or false
  output: {
    codeSplitting: {
      inlineChunks: {
        maxSize: 10 * 1024,
      },
    },
  },
};
```

Two practical changes in v1.5.0 make this safer to adopt in production libraries and applications:

- **`preserveEntrySignatures: 'exports-only'` support**: Previously, inlining common chunks required setting `preserveEntrySignatures: false`. Now `'exports-only'` is supported as well, letting entry modules keep their public export signatures while still folding small shared dependencies.
- **Bounded duplication**: `inlineChunks.maxDuplicatedSize` now defaults to `50 KiB`, capping how much duplicate code Rolldown will emit across the bundle.

The trade-off is standard for chunk inlining: you trade total compressed byte size and cross-route cache reuse for fewer HTTP requests and shallower dependency waterfalls. If your app has many routes sharing tiny utility modules, inlining up to a conservative `maxSize` removes request overhead without blowing up `maxDuplicatedSize`. On apps with a few large, long-lived shared vendor chunks, aggressive inlining works against browser caching. Details live in the [Inline Chunks guide](https://rolldown.rs/in-depth/inline-chunks).

## Source phase imports and smaller `import defer`

Rolldown v1.5.0 adds support for the [TC39 source phase imports proposal](https://github.com/tc39/proposal-source-phase-imports) for `.wasm` files and external modules, targeting browsers, Node.js, and Cloudflare Workers.

Using `import source` gives you the compiled `WebAssembly.Module` without instantiating or executing it on import:

```js
import source addModule from './add.wasm';

const { exports } = await WebAssembly.instantiate(addModule);
console.log(exports.add(1, 2));

// Dynamic form resolves to a promise for the WebAssembly.Module
const lazyModule = await import.source('./lazy.wasm');
```

In production apps, decoupling compilation from instantiation matters when you need to pass a compiled module across Workers, supply custom import objects at runtime, or defer instantiation until a specific feature path runs. For bundler plugin authors, Rolldown now forwards the source phase to resolve hooks and plugin context so custom loaders can inspect whether a module was requested as a source import. See the [Source Phase Imports guide](https://rolldown.rs/in-depth/source-phase-imports) for target-specific behavior.

Alongside source phase imports, `import defer` wrapper output is significantly tighter. On a Hono application targeting Cloudflare Workers, the size overhead of `import defer` compared to plain imports dropped from 6% to under 1%. A bug fix also ensures `this` binding and optional chaining are preserved on deferred member calls.

## Faster builds and lower peak memory

Compared with v1.4.0, Rolldown CLI builds run 13% to 20% faster with up to 12% lower peak memory, while Vite builds using Rolldown run up to 15% faster:

| Benchmark | Build time (v1.4.0 -> v1.5.0) | Peak memory |
| --- | --- | --- |
| `react-10000` | 602 ms -> 500 ms (−17%) | 947 MB -> 836 MB (−12%) |
| `react-dashboard` | 864 ms -> 690 ms (−20%) | 1,399 MB -> 1,322 MB (−6%) |
| `three` | 412 ms -> 358 ms (−13%) | 784 MB -> 699 MB (−11%) |
| `Vite, react-10000` | 695 ms -> 608 ms (−13%) | 1,051 MB -> 975 MB (−7%) |
| `Vite, react-dashboard` | 1,163 ms -> 994 ms (−15%) | 1,690 MB -> 1,676 MB (−1%) |

These measurements come from [IWANABETHATGUY-reproduction/benchmarks](https://github.com/IWANABETHATGUY-reproduction/benchmarks/tree/bench/react-dashboard-rolldown) running on an Apple M4 Pro with minification and source maps enabled. Single-machine Apple Silicon numbers will not map one-to-one onto Linux CI containers with fewer cores or slower disks, though a 6%–12% drop in peak RSS gives memory-constrained CI runners more breathing room during large minified source-map builds.

## Breaking dev-server change, deprecations, and correctness fixes

### Pull-based HMR and lazy compilation

The lone breaking change in v1.5.0 is in dev mode: Rolldown switches to pull-based HMR delivery with lazy compilation and notifies the host when a previously pulled HMR payload is no longer used. Instead of eagerly compiling and pushing every invalidated module on edit, the dev runtime compiles lazily and lets the client pull updates. If you maintain a custom dev server wrapper or HMR harness on top of Rolldown's dev APIs, verify that your client transport supports the pull protocol before upgrading.

### Deprecations and diagnostics

- **`isolatedDeclarationPlugin` deprecated**: It now logs a warning and is slated for removal in a later minor release. Migrate TypeScript isolated declaration builds to [rolldown-plugin-dts](https://github.com/sxzz/rolldown-plugin-dts).
- **`experimentalInlineCommonChunks` deprecated**: Rename to `output.codeSplitting.inlineChunks`.
- **Diagnostic improvements**: `experimental.onDemandWrapping` is now exposed and warns when it has no effect; `avoidRedundantChunkLoads` warns when a cyclic chunk graph prevents folding; and devtools build reports rank JavaScript no-op hooks first so you can spot plugins doing unnecessary cross-boundary work.

### Subtle production fixes

Several bug fixes in v1.5.0 address edge cases that are otherwise painful to debug in bundled output:

- **Vite manifest virtual entries**: `rolldown_plugin_vite_manifest` now keys virtual entries by their `id` rather than resolving them against `cwd`.
- **`__proto__` preservation**: `{ __proto__ }` remains an own property when its binding is renamed or inlined.
- **Dynamic import tree-shaking**: All exports of a dynamic import are kept when a method is called on an object rest binding.
- **Manual chunk group execution**: Emitted ES modules merged into a manual group now execute when their chunk loads.
- **CJS default interop**: `cjs.default.x` no longer incorrectly resolves to a top-level `x` export after a default import.

## Sources

- https://github.com/rolldown/rolldown/releases/tag/v1.5.0
- https://rolldown.rs/in-depth/inline-chunks
- https://rolldown.rs/in-depth/source-phase-imports
- https://github.com/tc39/proposal-source-phase-imports
- https://github.com/IWANABETHATGUY-reproduction/benchmarks/tree/bench/react-dashboard-rolldown
- https://github.com/sxzz/rolldown-plugin-dts
