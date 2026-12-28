---
title: "Nuxt Pro Tip: Don't Rely on Server Middleware to Protect Pages"
description: "Nuxt server middleware matches routes case-sensitively while pages do not, and encoded slashes bypass sensitive mode. Enforce access checks in API routes."
date: 2026-12-28
cover: /images/blog/2026-12-28-nuxt-server-middleware-case-routing.svg
tags: [pro-tip, nuxt, security, routing, middleware, nitro]
draft: false
---

A common Nuxt security mistake is registering a path-scoped server middleware with [`serverHandlers`](https://nuxt.com/docs/4.x/api/nuxt-config#serverhandlers) or [`addServerHandler`](https://nuxt.com/docs/4.x/api/kit/server#addserverhandler) on a prefix like `/admin` and assuming the corresponding pages under `app/pages/admin` are protected. On the surface it looks clean: one server-side gate before SSR runs. In practice, Nuxt's server middleware, page router, and route rules use three different path-matching behaviors, leaving straightforward bypasses through casing and URL encoding.

## The problematic pattern

Consider a configuration that attaches an authentication handler to `/admin` in `nuxt.config.ts`:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  serverHandlers: [
    {
      route: '/admin',
      handler: '~/server/middleware/require-admin',
    },
  ],
})
```

In this setup, a request to `/admin` hits `~/server/middleware/require-admin`. However, under Nuxt's default routing configuration, a request to `/Admin` or `/ADMIN/report` skips that middleware completely while still rendering the `/admin` and `/admin/report` pages.

## Why Nitro and Vue Router disagree on paths

As documented in [Nuxt's Custom Routing guide](https://nuxt.com/docs/4.x/guide/recipes/custom-routing), the mismatch comes from how each layer evaluates incoming URLs when `router.options.sensitive` is not enabled:

- **Server middleware is case-sensitive.** The `route` property on a handler registered via `serverHandlers` or `addServerHandler` matches strictly on exact casing. `/admin` does not match `/Admin` or `/ADMIN/report`.
- **Page routing is case-insensitive by default.** Vue Router matches `/Admin` and `/ADMIN/report` against `pages/admin/index.vue` and `pages/admin/report.vue` and renders them normally.
- **Route rules lowercase both sides.** Unless `router.options.sensitive` is `true`, Nuxt matches [route rules](https://nuxt.com/docs/4.x/guide/concepts/rendering#route-rules) by lower-casing both the incoming request path and the rule pattern. A rule for `/products/**` applies to `/Products/ABC1`, which further masks the fact that server middleware on `/products` would not.

The result is an asymmetric boundary: route rules and Vue Router normalize case, while path-scoped server middleware enforces exact casing.

## Why `router.options.sensitive` still falls short

You might try to close the gap by turning on case-sensitive matching in Vue Router. Note two configuration traps here.

First, `sensitive` belongs to the subset of JSON-serializable [router options](https://nuxt.com/docs/4.x/api/nuxt-config#router) (`linkActiveClass`, `linkExactActiveClass`, `end`, `sensitive`, `strict`, `hashMode`, `scrollBehaviorType`) that must live in `nuxt.config.ts`. If you set `sensitive` inside `app/router.options.ts`, the Nuxt build fails:

```ts
// nuxt.config.ts — valid
export default defineNuxtConfig({
  router: {
    options: {
      sensitive: true,
    },
  },
})
```

```ts
// app/router.options.ts — breaks the build if you set `sensitive` here
import type { RouterConfig } from '@nuxt/schema'

export default {
  // Do NOT set `sensitive` in this file
} satisfies RouterConfig
```

(If you opt into `future.compatibilityVersion: 5`, Nuxt flips the default so routing is case-sensitive to match server routes, and you set `router.options.sensitive: false` to opt out.)

Second—and more importantly—setting `router.options.sensitive: true` only fixes case variants, **not encoded slashes**. A server middleware registered for `/admin/reports` will not execute for a request to `/admin%2Freports`. Meanwhile, a catch-all page route receives the decoded parameter `admin/reports` and renders. Because URL encoding and path decoding happen differently across the server handler matcher and the page router, path-scoped server middleware remains an unreliable access boundary for pages.

## The improved pattern: authorize inside data routes

Do not rely on server middleware path prefixes to protect page routes. Keep sensitive data and privileged operations out of the unauthenticated page shell, and enforce authentication and authorization directly inside the server routes or API endpoints that return the protected data.

If you also want consistent case behavior across pages, route rules, and server handlers, pair route-level authorization with `router.options.sensitive: true` in `nuxt.config.ts`—just treat `sensitive` as a URL canonicalization setting rather than a security boundary:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  router: {
    options: {
      sensitive: true,
    },
  },
})
```

While auditing custom routing configuration, keep the boundary between `app/router.options.ts` and build-time hooks clear as well:

- Use `nuxt.config.ts` (`router.options`) for serializable options such as `sensitive`, `strict`, `hashMode`, or `scrollBehaviorType`.
- Use `app/router.options.ts` when you need non-serializable functions like custom `history` or `routes`. Keep in mind that routes returned from `router.options.ts` are **not** augmented with `definePageMeta` metadata from their target components.
- Use the build-time `pages:extend` hook (or [`extendPages` / `extendRouteRules`](https://nuxt.com/docs/4.x/api/kit/pages) in a Nuxt module) when adding or filtering routes that need `definePageMeta` extraction.
- If a module registers router options via `pages:routerOptions`, pass `optional: true` unless you intend to force page-based routing on when no `pages` directory is used.

## Trade-offs and when the original pattern still fits

Enforcing `router.options.sensitive: true` eliminates silent case mismatches between route rules, Vue Router, and server handlers, which simplifies debugging caching rules and middleware behavior. The trade-off is stricter URL handling: inbound links with mixed casing (such as `/Products/ABC1` hitting a `/products/**` route rule) will stop matching unless you explicitly redirect or handle canonicalization. On content-heavy or marketing sites running with `future.compatibilityVersion: 5`, setting `router.options.sensitive: false` is still the right choice if external links regularly vary in case and no security assumptions rest on route casing.

Path-scoped server middleware registered through `serverHandlers` or `addServerHandler` is still useful for non-security, cross-cutting concerns—such as attaching headers or instrumenting specific API prefixes—as long as every endpoint returning protected data verifies the caller's session and permissions on its own.

## Sources

- [Nuxt Custom Routing Guide](https://nuxt.com/docs/4.x/guide/recipes/custom-routing)
- [Nuxt Configuration: `router`](https://nuxt.com/docs/4.x/api/nuxt-config#router)
- [Nuxt Configuration: `serverHandlers`](https://nuxt.com/docs/4.x/api/nuxt-config#serverhandlers)
- [Nuxt Kit: `addServerHandler`](https://nuxt.com/docs/4.x/api/kit/server#addserverhandler)
- [Nuxt Kit: Pages Utilities](https://nuxt.com/docs/4.x/api/kit/pages)
- [Nuxt Rendering Modes: Route Rules](https://nuxt.com/docs/4.x/guide/concepts/rendering#route-rules)
