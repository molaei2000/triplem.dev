---
title: "Rolldown 1.6.0: Lower Memory, Standard Decorators, and Cloudflare Workers Support"
description: "Rolldown 1.6.0 cuts build peak memory usage by up to 27 percent, compiles standard decorators natively via Oxc, and introduces workerd support."
date: 2026-12-24
cover: /images/blog/2026-12-24-rolldown-1-6-memory-decorators-workerd.svg
tags: [rolldown, vite, tooling, performance, javascript]
draft: false
---

Rolldown `v1.6.0` brings significant performance and ecosystem updates. As a minor release, it focuses on reducing peak memory consumption across large codebases, introducing native support for standard decorators via Oxc, expanding Rolldown into environments without WebAssembly threads via a new `@rolldown/workerd` package, and adding the `renderBundle` hook. 

These updates directly impact build infrastructure performance, bundle tooling choices, and edge deployment capabilities for large-scale front-end architectures.

## What Changed in Rolldown 1.6.0

### 1. Significant Memory Reductions

Compared to version `v1.5.1`, peak memory usage has dropped between 9% and 27% across standard benchmarks. For heavy production repositories—such as LobeHub, a Vite application spanning 29,000 modules—building now consumes over 1 GB less peak memory while keeping build execution times steady.

| Benchmark | Build Time Impact | Peak Memory Reduction |
| --- | --- | --- |
| `react-10000` | 500 → 500 ms (0%) | 831 → 610 MB (−27%) |
| `react-dashboard` | 690 → 697 ms (+1%) | 1,320 → 1,077 MB (−18%) |
| `three` | 357 → 360 ms (+1%) | 706 → 627 MB (−11%) |
| Vite, `react-10000` | 606 → 602 ms (−1%) | 959 → 740 MB (−23%) |
| Vite, `react-dashboard` | 964 → 970 ms (+1%) | 1,661 → 1,414 MB (−15%) |
| Vite, LobeHub | 16.07 → 16.07 s (0%) | 4,520 → 3,416 MB (−24%) |
| Vite, LobeHub (with sourcemaps) | 16.81 → 16.66 s (−1%) | 5,272 → 4,794 MB (−9%) |

*(Benchmarks measured on an Apple M4 Pro. Vite rows rely on Vite `8.4` with Rolldown swapped to each version.)*

Furthermore, generated source map files on disk are smaller because repeated names are now stored once.

### 2. Native Standard Decorators Compilation

Rolldown now compiles [standard decorators](https://github.com/tc39/proposal-decorators) and `accessor` fields directly using Oxc. This eliminates the need for an external down-levelling plugin when targeting standard ECMAScript versions.

```ts
class Cart {
  @tracked accessor total = 0;

  @logged
  add(price: number) {
    this.total += price;
  }
}
```

To enable this in your configuration, set `transform.target` to a specific environment target like `es2022`:

```js
// rolldown.config.js
export default {
  input: 'src/main.ts',
  transform: {
    target: 'es2022',
  },
};
```

If your configuration uses `esnext` or omits `transform.target`, decorators are preserved as written. Legacy TypeScript decorators (`experimentalDecorators`) remain fully compatible via `transform.decorator.legacy`.

### 3. Rolldown in Cloudflare Workers via `@rolldown/workerd`

The new `@rolldown/workerd` package runs Rolldown on a single thread, unlocking environments where WebAssembly threads are unavailable, such as Cloudflare Workers and standard web browser pages. 

Because environments like Workers lack a native file system, asset loading and module resolution are managed through plugins:

```js
import { build } from '@rolldown/workerd';

export default {
  async fetch(request) {
    const source = await request.text();
    const { output } = await build({
      input: 'app.ts',
      plugins: [
        {
          name: 'app',
          resolveId: (id) => id,
          load: () => source,
        },
      ],
      output: { minify: true },
      write: false,
    });
    return new Response(output[0].code);
  },
};
```

Targeting this capability requires a Cloudflare Worker compatibility date of `2025-08-15` or later without active conflicting flags. In benchmarks, initial builds inside a fresh Worker run between 1.6x and 3.2x faster than `esbuild-wasm`, while consuming less Wasm memory.

---

## Breaking Changes to Note

This release contains one critical breaking change affecting CommonJS (CJS), IIFE, and UMD module outputs. Review your build configurations and chunk outputs before upgrading production pipelines. Consult the official repository notes for full migration guidance.

## Sources
- [Rolldown v1.6.0 Release Notes](https://github.com/rolldown/rolldown/releases/tag/v1.6.0)
