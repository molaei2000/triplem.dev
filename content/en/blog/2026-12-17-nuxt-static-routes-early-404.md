---
title: "Nuxt pro tip: enable experimental.staticRoutes and early404 for fixed route tables"
description: "Enable experimental.staticRoutes and early404 in Nuxt 4 to cache the server route matcher across requests and reject unmatched traffic before loading Vue."
date: 2026-12-17
cover: /images/blog/2026-12-17-nuxt-static-routes-early-404.svg
tags: [nuxt, pro-tip, performance, caching]
draft: false
---

Most production Nuxt applications have a fixed route table once the build finishes. Yet by default, Nuxt still runs as if any plugin or request might mutate routes at runtime. You pay that tax on two fronts: the server rebuilds the route matcher on every request, and unmatched traffic—broken links, API probes, and vulnerability scanners—boots your Vue app, plugins, and middleware before resolving to a 404.

In Nuxt 4, enabling [`experimental.staticRoutes`](https://nuxt.com/docs/4.x/guide/going-further/experimental-features#staticroutes) and [`experimental.early404`](https://nuxt.com/docs/4.x/guide/going-further/experimental-features#early404) removes both bottlenecks when your route table is known at build time.

## The cost of runtime route flexibility

Without `staticRoutes`, Nuxt preserves support for runtime route mutations via [`useRouter()`](https://nuxt.com/docs/4.x/api/composables/use-router) (`router.addRoute()`, `router.removeRoute()`, and `router.clearRoutes()`). Because the route table is treated as mutable, the server cannot share a single compiled route matcher across requests.

On a small application with a handful of routes, that overhead hides in the noise. Once your app grows to a couple of hundred pages, rebuilding the route matcher per request accounts for roughly half of the server rendering time of a small page.

The second cost comes from unmatched URLs. When a request hits `/wp-login.php` or a stale marketing URL, Nuxt's default path still initializes the Vue app, runs plugins, and executes route middleware before discovering nothing matched.

Teams often reinforce this dynamic setup by registering special routes inside a Nuxt plugin or redirecting unknown paths from route middleware:

```ts
// plugins/custom-routes.ts — forces runtime route mutability
export default defineNuxtPlugin(() => {
  const router = useRouter()

  router.addRoute({
    name: 'legacy-promo',
    path: '/promo-2026',
    component: () => import('~/components/LegacyPromo.vue'),
  })
})
```

```ts
// middleware/legacy-redirects.global.ts — relies on unknown paths booting the app
export default defineNuxtRouteMiddleware((to) => {
  if (to.path === '/old-pricing') {
    return navigateTo('/pricing', { redirectCode: 301 })
  }
})
```

Both patterns prevent Nuxt from treating your routes as static at build time and force full app initialization on every unknown path.

## Freezing routes at build time with staticRoutes

If your application does not mutate routes at runtime, enable `experimental.staticRoutes` in `nuxt.config.ts`:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  experimental: {
    staticRoutes: true,
  },
})
```

Enabling `staticRoutes` does three things:

1. **Builds the server route matcher once per distinct `routes` array** instead of once per request. On apps with a couple of hundred pages, Nuxt's documentation notes this roughly halves server time for small pages.
2. **Enables `experimental.early404` automatically**, unless you explicitly set `early404: false`.
3. **Locks down runtime route mutation APIs.** Calling `router.addRoute()`, `router.removeRoute()`, or `router.clearRoutes()` throws an error, and those methods are removed from the TypeScript return type of `useRouter()` so invalid calls fail type-checking during development.

If you need programmatic routes that do not come from files in `pages/`, register them at build time using the [`pages:extend`](https://nuxt.com/docs/4.x/api/advanced/hooks#nuxt-hooks-build-time) hook instead of a runtime plugin:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  hooks: {
    'pages:extend'(pages) {
      pages.push({
        name: 'legacy-promo',
        path: '/promo-2026',
        file: '~/components/LegacyPromo.vue',
      })
    },
  },
  experimental: {
    staticRoutes: true,
  },
})
```

Moving route registration into `pages:extend` puts those routes into the build output, allowing both the shared matcher and build-time 404 compilation to include them.

## How early404 isolates unmatched traffic

With `early404` enabled—either implicitly through `staticRoutes: true` or directly via `experimental.early404: true`—Nuxt compiles all page routes and aliases into a static route matcher at build time. Incoming requests are checked against that matcher before server-side rendering begins.

When a path cannot match any compiled route:

- **App initialization is skipped.** Nuxt does not load the Vue app, its plugins, or route middleware on the server for that request.
- **Non-HTML requests fail cheaply.** Requests without an `Accept: text/html` header—such as API clients and most automated scanners—receive a JSON error response without loading the app at all, unless `future.compatibilityVersion` is set to `5`.
- **HTML requests still render the error page.** Browsers requesting a missing HTML document go straight to server-rendering your error page without running app-level plugins or middleware first.
- **CDNs can cache 404 misses.** If a [`cache` route rule](https://nuxt.com/docs/4.x/guide/concepts/rendering#hybrid-rendering) covers the unmatched path, Nuxt advertises the rule's `maxAge` in `Cache-Control` on `GET` and `HEAD` misses as well, letting an edge cache or CDN absorb repeated requests for dead URLs.

If you want the shared per-build route matcher from `staticRoutes` without changing 404 handling, you can keep `early404` disabled explicitly:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  experimental: {
    staticRoutes: true,
    early404: false,
  },
})
```

## Trade-offs and automatic fallbacks

Because both options live under `experimental`, their APIs or behavior may change in future Nuxt releases. Beyond experimental status, enabling them introduces concrete behavioral trade-offs you need to audit before turning them on in production:

- **Middleware redirects on unknown paths stop firing.** Under `early404`, requests that fail the build-time matcher never reach route middleware. If you redirect legacy URLs inside global middleware (rather than server rules or Nitro), those redirects will turn into 404s.
- **Runtime `router.addRoute()` breaks.** Any plugin or component calling `addRoute()`, `removeRoute()`, or `clearRoutes()` will throw under `staticRoutes`. Enabling `early404` alone also removes `addRoute` from `useRouter()` types to surface incompatibilities early.
- **Compatibility version differences.** Note that the JSON error shortcut for requests lacking `Accept: text/html` is bypassed when `future.compatibilityVersion` is `5`.

Nuxt also automatically disables `early404` in situations where a static build-time matcher cannot accurately represent your routes:

- During local development.
- When `hashMode` is enabled.
- When a root-level catch-all page such as `pages/[...slug].vue` exists, because it matches every path.
- When a custom `app/router.options` file may modify `routes` (a default export that is a plain object without a `routes` key remains compatible).

## When to keep the default behavior

Keep runtime route mutability when your architecture genuinely depends on adding or removing Vue Router entries after boot, when your site relies on a root `pages/[...slug].vue` catch-all for CMS-driven URLs, or when legacy redirect logic lives inside Vue route middleware rather than Nitro or edge rules. In every other case—especially content, SaaS, and marketing apps with hundreds of file-based routes—turning on `experimental.staticRoutes` cuts per-request server work and shields your SSR runtime from unmatched traffic.

## Sources

- [Experimental Features — Nuxt Documentation](https://nuxt.com/docs/4.x/guide/going-further/experimental-features)
- [Hybrid Rendering — Nuxt Documentation](https://nuxt.com/docs/4.x/guide/concepts/rendering#hybrid-rendering)
- [useRouter — Nuxt Documentation](https://nuxt.com/docs/4.x/api/composables/use-router)
- [Nuxt Hooks (Build Time) — Nuxt Documentation](https://nuxt.com/docs/4.x/api/advanced/hooks#nuxt-hooks-build-time)
