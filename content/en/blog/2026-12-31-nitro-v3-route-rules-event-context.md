---
title: "Nitro v3.0.26123000 Released: Route Rules on Event Context"
description: "Nitro v3.0.26123000 exposes matched route rules and their patterns on event context, fixes Cloudflare binding dedupe, and watches Vite scan dirs outside the root."
date: 2026-12-31
cover: /images/blog/2026-12-31-nitro-v3-route-rules-event-context.svg
tags: [nitro, node, deployment, tooling]
draft: false
---

Nitro `v3.0.26123000` has been released, bringing targeted improvements to runtime request context introspection, Vite scanning behavior, and preset-specific deployment packaging. For engineers building observability, edge runtimes, and custom middleware on top of Nitro, the headline change is that server code can now see which route rule pattern answered a request, not just the merged options.

### What Changed in Nitro v3.0.26123000

- **Matched route rules on the event context**: `event.context.matchedRules` exposes each route rule that matched the request together with the pattern it came from ([#5376](https://github.com/nitrojs/nitro/pull/5376)). The same data is now typed on the return value of `getRouteRules()`.
- **Vite Integration**: Fixes server scan behavior to properly watch missing directories located outside the primary Vite root directory ([#5365](https://github.com/nitrojs/nitro/pull/5365)).
- **Cloudflare Binding Cleanup**: Limits name deduplication to binding lists to prevent unintended overrides ([#5359](https://github.com/nitrojs/nitro/pull/5359)).
- **Task Runner Fixes**: `runTask` now ignores inherited `Object.prototype` keys ([#5369](https://github.com/nitrojs/nitro/pull/5369)).
- **Vercel Preset Update**: Triggered functions are now served from their own function ([#5378](https://github.com/nitrojs/nitro/pull/5378)).
- **Zephyr Preset Support**: Resolves `workerd` entries and adds support for static deployments ([#5362](https://github.com/nitrojs/nitro/pull/5362)).

### Why It Matters for Production Applications

Nitro already merged every matching route rule into `event.context.routeRules`. That object tells you *what* applies to a request (for example, that `cors` is enabled or a `proxy` target is set), but not *which rule key* it came from. Once rules are merged, the pattern is lost.

That gap matters for anything that names a request after its route: tracing spans, structured logs, and metrics. A request to `/blog/hello` that was answered by a `proxy` rule keyed `/blog/:slug` could only be reported by its concrete URL, or by guessing the key from the merged options, which fails as soon as the key contains a parameter. The PR cites a concrete case: the Sentry SDK wanted to name the server span of a proxied request after its route rule ([getsentry/sentry-javascript#27853](https://github.com/getsentry/sentry-javascript/issues/27853)).

`event.context.matchedRules` keeps the source. Each entry has a `route`: the most specific pattern that contributed to that rule, normalized without the HTTP method and the `baseURL`.

```ts [middleware/rules.ts]
import { defineHandler } from "nitro";

// routeRules: {
//   "/**": { headers: { "x-nitro": "first" } },
//   "/blog/:slug": { cors: true },
// }
export default defineHandler((event) => {
  // GET /blog/hello
  event.context.matchedRules?.cors?.route; // "/blog/:slug"
  event.context.matchedRules?.headers?.route; // "/**"
});
```

`event.context.routeRules` still holds the merged options by rule name; `matchedRules` sits next to it with the patterns attached. The match is recorded on the original pathname, before any middleware rewrites the URL, and it comes from the same memoized match object, so there is no per-request copy. Apps without route rules get no added code.

If you only have a method and a path (outside a request, or in tooling), `getRouteRules(method, pathname).matchedRules` returns the same data with a correct type.

### Behavior Change: Route Rules Are Now Frozen

Matched rules are shared between requests, so a mutation on one request could leak into later ones (and, for rule options, into other paths). To prevent that, each match is now deeply frozen the first time a method and path are matched:

```ts
// ❌ Now throws a TypeError at runtime
event.context.routeRules.headers["x-custom"] = "value";

// ✅ Make a copy instead
const headers = { ...event.context.routeRules?.headers, "x-custom": "value" };
```

`getRouteRules()` and `event.context.matchedRules` are typed as deeply read-only, so writes to them fail type-checking. `event.context.routeRules` is only typed as a shallow `Readonly` by h3, which means a nested write like the one above still compiles and only fails at runtime. Search your server code and plugins for in-place writes to `routeRules` before upgrading.

### Preset and Build Reliability Updates

For applications targeting multiple serverless and edge targets, the preset-level adjustments address notable edge cases:

1. **Vercel**: Triggered functions now get their own function output instead of sharing one, so check your Vercel output layout if you rely on its structure.
2. **Cloudflare & Zephyr**: Fixing name deduplication for Cloudflare bindings ensures that multi-binding environments (KV namespaces, D1 databases, R2 buckets, and Service Bindings) map cleanly without accidental overrides. Zephyr now resolves `workerd` entries and supports static deployments.

### Migration and Compatibility

- Replace any in-place mutation of `event.context.routeRules` with a copy, as described above.
- If your monorepo places shared server utilities outside the Vite root, verify that those directories are now picked up by the dev watcher.
- If you previously wrote rule keys into rule options at build time just to read them back at runtime, you can switch to `event.context.matchedRules[rule].route`.

## Sources

- [Nitro GitHub Release v3.0.26123000](https://github.com/nitrojs/nitro/releases/tag/v3.0.26123000)
- [nitrojs/nitro#5376: expose matched route rules on event context](https://github.com/nitrojs/nitro/pull/5376)
- [Nitro Compare View](https://github.com/nitrojs/nitro/compare/v3.0.26122300...v3.0.26123000)
