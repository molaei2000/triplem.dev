---
title: "Nuxt pro tip: set SSR headers with useResponseHeader, and watch middleware order and client navigations"
description: "Use Nuxt's useResponseHeader composable (v3.14+) to set server HTTP headers from pages, components, and middleware, while avoiding overwrite and SPA traps."
date: 2026-12-13
cover: /images/blog/2026-12-13-nuxt-use-response-header.svg
tags: [nuxt, pro-tip, middleware, caching]
draft: false
---

When an SSR route in Nuxt needs dynamic HTTP response headers—such as per-page `Cache-Control` directives, `X-Robots-Tag` rules driven by fetched data, or diagnostic tags for a CDN—teams often reach for custom server handlers or duplicate route-matching logic outside the Vue app. Conversely, developers who adopt [`useResponseHeader`](https://nuxt.com/docs/4.x/api/composables/use-response-header) (available since Nuxt v3.14+) frequently run into two subtle production issues: unintended overwrites across middleware and nested components, and header logic that silently does nothing during client-side navigation.

## How `useResponseHeader` fits into universal code

[`useResponseHeader`](https://nuxt.com/docs/4.x/api/composables/use-response-header), implemented in Nuxt's SSR composable layer ([`packages/nuxt/src/app/composables/ssr.ts`](https://github.com/nuxt/nuxt/blob/main/packages/nuxt/src/app/composables/ssr.ts)), lets you bind a server HTTP response header directly from pages, components, plugins, and [route middleware](https://nuxt.com/docs/4.x/directory-structure/app/middleware). Instead of splitting route awareness between a separate server layer and your Vue tree, you request a reactive handle for the header name and assign its `.value`:

```vue
<!-- app/pages/articles/[slug].vue -->
<script setup lang="ts">
const robotsHeader = useResponseHeader('X-Robots-Tag')

// Value computed from route data or runtime state during SSR
const isArchived = true
if (isArchived) {
  robotsHeader.value = 'noindex, nofollow'
}
</script>

<template>
  <article>
    <h1>Archived Article</h1>
  </article>
</template>
```

Because the composable is safe to call in universal code, you do not need separate server-only files just to attach a header that depends on data resolved inside `<script setup>`. That convenience, however, comes with execution-order and rendering-boundary constraints that matter in larger codebases.

## Mistake 1: scattering header writes across middleware and leaf components

A common pattern in growing Nuxt apps is setting a baseline header in [route middleware](https://nuxt.com/docs/4.x/directory-structure/app/middleware) and letting individual pages or shared UI components mutate headers independently.

```ts
// app/middleware/cache-defaults.global.ts
export default defineNuxtRouteMiddleware(() => {
  const cacheControl = useResponseHeader('Cache-Control')
  cacheControl.value = 'public, max-age=300'
})
```

```vue
<!-- app/components/FeatureBanner.vue -->
<script setup lang="ts">
// Problematic: a nested UI component quietly overwrites the route's caching policy
const cacheControl = useResponseHeader('Cache-Control')
cacheControl.value = 'private, no-store'
</script>
```

Two issues emerge here:

1. **Last-write-wins semantics:** Calling `useResponseHeader('Cache-Control')` in multiple places targets the same header entry. Middleware runs before page setup, and parent components execute before child components. Assigning `.value` directly replaces whatever was set earlier rather than merging directives.
2. **Poor auditability:** When a deeply nested component mutates HTTP headers as a side effect of rendering, debugging why a production route suddenly stopped caching at the CDN requires tracing the entire component tree instead of checking a single route boundary.

### The improved pattern

Keep header ownership at explicit route boundaries—route middleware for cross-cutting defaults and top-level page components (or dedicated composables called directly by pages) for route-specific overrides. When middleware and pages both touch a header, make composition or precedence explicit:

```ts
// app/middleware/cache-defaults.global.ts
export default defineNuxtRouteMiddleware((to) => {
  const cacheControl = useResponseHeader('Cache-Control')

  // Apply a baseline only when no stricter policy has been assigned
  if (!cacheControl.value) {
    cacheControl.value = to.meta.requiresAuth
      ? 'private, no-store'
      : 'public, max-age=300'
  }
})
```

```vue
<!-- app/pages/account/billing.vue -->
<script setup lang="ts">
definePageMeta({ requiresAuth: true })

// Or override deliberately at the page boundary when the policy depends on fetched data
const cacheControl = useResponseHeader('Cache-Control')
cacheControl.value = 'private, no-store'
</script>
```

If a child component discovers a condition that affects the response (for example, personalized data inside a widget), surface that requirement via page metadata, a shared composable owned by the page, or explicit props rather than mutating response headers from inside reusable presentation components.

## Mistake 2: expecting `useResponseHeader` to run on client-side navigations

Because `useResponseHeader` lives in universal code alongside pages and `defineNuxtRouteMiddleware`, it is easy to forget that it only affects an actual server HTTP response.

Consider a middleware or page that sets a custom header for every route visit:

```ts
// app/middleware/tenant-header.ts
export default defineNuxtRouteMiddleware((to) => {
  const tenantHeader = useResponseHeader('X-Tenant-Scope')
  tenantHeader.value = String(to.params.tenant ?? 'default')
})
```

On the initial SSR document request to `/acme/dashboard`, the server executes the middleware, attaches `X-Tenant-Scope: acme` to the HTML response, and returns it to the browser. When the user then clicks an internal link to `/globex/dashboard`, Nuxt performs a client-side navigation. The middleware runs in the browser, `tenantHeader.value` is assigned in memory, and no HTTP document request hits the Nuxt server—meaning no `X-Tenant-Scope` response header is emitted for that navigation.

That distinction matters for two reasons:

- **Observability and analytics:** Do not rely on `useResponseHeader` for telemetry headers that you expect to inspect on every page view; you will only see them on hard loads and initial SSR hits.
- **Security and cache boundaries:** If downstream proxies or client code assume a header set by `useResponseHeader` reflects the *current* client-side route state, SPA transitions will leave that assumption stale.

## Trade-offs: when to use `useResponseHeader` vs other layers

`useResponseHeader` works best when an HTTP response header on an SSR HTML document depends on runtime logic inside your Nuxt app—such as values derived from fetched page data, route parameters, or plugin state—and you want that logic co-located with the page or [route middleware](https://nuxt.com/docs/4.x/directory-structure/app/middleware) rather than maintained in a separate server file.

It is the wrong tool in three cases:

1. **Static, path-based headers across many routes:** Security headers, CORS policies, or fixed asset caching rules that do not depend on component or page data belong at the server, edge, or reverse-proxy layer, where they also cover static files and API endpoints that never execute Vue rendering.
2. **Prerendered or statically hosted routes:** If a route is served purely as static HTML from object storage or a CDN without hitting a Nuxt server per request, server-time `useResponseHeader` calls do not execute per visitor; header behavior depends on what your static host or CDN serves.
3. **API and non-HTML endpoints:** `useResponseHeader` targets the Nuxt app's SSR composable layer (`packages/nuxt/src/app/composables/ssr.ts`), not standalone server endpoints outside the Vue app lifecycle.

Used within those boundaries—at the middleware or page level, and strictly for SSR document responses—`useResponseHeader` eliminates server-matching duplication without hiding HTTP behavior inside your UI tree.

## Sources

- [Nuxt Documentation: `useResponseHeader`](https://nuxt.com/docs/4.x/api/composables/use-response-header)
- [Nuxt Documentation: `app/middleware` directory](https://nuxt.com/docs/4.x/directory-structure/app/middleware)
- [Nuxt Source: `packages/nuxt/src/app/composables/ssr.ts`](https://github.com/nuxt/nuxt/blob/main/packages/nuxt/src/app/composables/ssr.ts)
