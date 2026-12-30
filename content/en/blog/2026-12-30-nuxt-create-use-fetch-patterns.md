---
title: "Nuxt Pro Tip: Use createUseFetch Correctly for Custom API Clients and Typed Routes"
description: "Use Nuxt's createUseFetch compiler macro instead of manual useFetch wrappers, choose object vs function mode deliberately, and type external API routes."
date: 2026-12-30
cover: /images/blog/2026-12-30-nuxt-create-use-fetch-patterns.svg
tags: [nuxt, pro-tip, data-fetching, typescript]
draft: false
---

Teams commonly wrap [`useFetch`](https://nuxt.com/docs/4.x/api/composables/use-fetch) in a hand-rolled helper to share a `baseURL`, attach a custom `$fetch` instance, or bake in default options. In Nuxt 4, [`createUseFetch`](https://nuxt.com/docs/4.x/api/composables/create-use-fetch) replaces those manual wrappers, but treating it like a plain runtime factory function introduces subtle bugs around key injection, Nuxt instance scope, and option precedence.

## The problematic pattern

Two anti-patterns show up frequently when configuring shared API clients:

```ts
// ❌ 1. Manual wrapper function around useFetch
export function useAPI(url: string, options: Record<string, any> = {}) {
  return useFetch(url, {
    $fetch: useNuxtApp().$api as typeof $fetch,
    ...options,
  })
}

// ❌ 2. Calling useNuxtApp() inside plain-object createUseFetch
export const useBrokenAPI = createUseFetch({
  $fetch: useNuxtApp().$api as typeof $fetch,
})
```

The manual wrapper loses the full overload and return-type inference of `useFetch` unless you replicate its generic signatures by hand, and custom wrappers outside the macro's contract risk breaking Nuxt's automatic build-time de-duplication key injection. The second snippet fails immediately at runtime because the plain object is evaluated at module scope, where no Nuxt app instance exists for [`useNuxtApp()`](https://nuxt.com/docs/4.x/api/composables/use-nuxt-app) to read.

## Why createUseFetch requires macro rules and function mode

`createUseFetch` is not an ordinary helper—it is a **compiler macro**. Nuxt relies on static analysis to inject de-duplication keys at build time, which only works when `createUseFetch` is declared as an **exported** binding inside `composables/` (or another directory scanned by the Nuxt compiler). Wrapping it inside an unexported factory, moving it to an unscanned utility folder, or re-wrapping `useFetch` in arbitrary functions bypasses that transform.

Equally important is the distinction between its two signatures:

1. **Default mode (plain object):** Options passed to `createUseFetch({ ... })` act as defaults that any caller can override per call.
2. **Override mode (function):** Options returned from `createUseFetch((callerOptions) => ({ ... }))` run at the call site and **override** the caller's options unless you explicitly spread `callerOptions`.

## The improved pattern

When injecting a plugin-provided `$fetch` client or reading runtime Nuxt context, switch to the function signature so `useNuxtApp()` executes inside the setup context of each call site:

```ts
// app/composables/useAPI.ts
export const useAPI = createUseFetch(callerOptions => ({
  $fetch: useNuxtApp().$api as typeof $fetch,
  ...callerOptions,
}))
```

Notice the spread order. Putting `...callerOptions` after `$fetch` lets callers override `$fetch` or pass `lazy`, `query`, and `transform` as usual. If you instead need strict enforcement—such as locking `baseURL` or forcing auth headers so a component cannot accidentally point requests elsewhere—place enforced keys *after* `...callerOptions` or omit the spread for those fields:

```ts
// app/composables/useInternalAPI.ts
export const useInternalAPI = createUseFetch(callerOptions => ({
  ...callerOptions,
  baseURL: 'https://api.nuxt.com',
}))
```

When you only need overridable static defaults like `baseURL` or `lazy: true`, stick to the plain-object form:

```ts
// app/composables/usePublicAPI.ts
export const usePublicAPI = createUseFetch({
  baseURL: 'https://api.nuxt.com',
  lazy: true,
})
```

Callers can then override `baseURL` on a single request (`usePublicAPI('/modules', { baseURL: 'https://other-api.com' })`) without rewriting the composable.

## Typing external APIs without polluting app routes

From Nuxt 4.6 onward, `createUseFetch` accepts a `routes` property so you can type third-party endpoints directly on the client composable. This works even when `experimental.routeTypedFetch` is disabled:

```ts
// app/composables/usePetStore.ts
import type { DynamicParam, Endpoint } from 'nuxt/app'

interface Pet {
  id: number
  name: string
}

interface PetStoreRoutes {
  '/pets': {
    [Endpoint]: {
      GET: { response: Pet[], query: { limit?: number } }
      POST: { response: Pet, body: { name: string } }
    }
    [DynamicParam]: {
      [Endpoint]: { GET: { response: Pet } }
    }
  }
}

export const usePetStore = createUseFetch({
  baseURL: 'https://api.example.com',
  routes: {} as PetStoreRoutes,
})
```

Inside a component, `data` and request options are inferred from `PetStoreRoutes`:

```vue
<script setup lang="ts">
const { data: pets } = await usePetStore('/pets', { query: { limit: 10 } })
const { data: pet } = await usePetStore('/pets/42')
await usePetStore('/pets', { method: 'post', body: { name: 'Rex' } })
</script>
```

Only the type of `routes` is inspected; the `{}` placeholder is dropped before any request executes. Paths are matched **as written**—do not prefix them with `baseURL`. Crucially, these declared routes stay isolated to `usePetStore` and are not merged into your Nuxt server route types, leaving plain `$fetch` and `useFetch` untouched. If you maintain an OpenAPI schema, [`fetchdts`](https://github.com/unjs/fetchdts) (`compileRoutes` from `fetchdts/compiler`) can generate this exact interface shape for you.

By default, typos or undeclared HTTP methods still compile and fall back to `unknown`. To turn unmatched paths or methods into compile-time errors, opt into [`routeTypedFetch`](https://nuxt.com/docs/4.x/guide/going-further/experimental-features#routetypedfetch) and [`strictRouteTypes`](https://nuxt.com/docs/4.x/guide/going-further/experimental-features#strictroutetypes) in `nuxt.config.ts`:

```ts
export default defineNuxtConfig({
  experimental: {
    routeTypedFetch: true,
    strictRouteTypes: true,
  },
})
```

## Extending behavior with addons instead of wrappers

Another common reason engineers wrap `useFetch` manually is to attach cross-cutting behavior—such as revalidating on window focus—and expose extra reactive properties. In Nuxt 4.6, `createUseFetch` supports an `addons` array built with [`defineUseFetchAddon`](https://nuxt.com/docs/4.x/api/utils/define-use-fetch-addon):

```ts
// app/composables/useCustomFetch.ts
import { useWindowFocus } from '@vueuse/core'

const refreshOnFocus = defineUseFetchAddon({
  setup: (options: UseFetchAddonOptions<{ refreshOnFocus?: boolean }>) => {
    if (import.meta.server || !options.refreshOnFocus) {
      return
    }

    return (asyncData) => {
      const focused = useWindowFocus()
      watch(focused, (isFocused) => {
        if (isFocused) {
          asyncData.refresh()
        }
      })

      return { focused }
    }
  },
})

export const useCustomFetch = createUseFetch({
  addons: [refreshOnFocus],
})
```

An addon's `setup` function runs before `useAsyncData`, augments the call-site options type (`{ refreshOnFocus?: boolean }`), and can return a post-`useAsyncData` hook that extends the returned object.

## Trade-offs and when another pattern fits better

Using `createUseFetch` comes with clear constraints:

- **Compiler placement:** Because it is a compiler macro, you must declare it as an exported variable inside `composables/` or another compiler-scanned directory. If you need dynamically instantiated clients created inside non-exported helper modules or runtime factories, `createUseFetch` is not the right primitive.
- **Silent overrides in function mode:** Forgetting `...callerOptions` in the function signature silently discards call-site options like `query`, `watch`, or `lazy`. Audit the spread order carefully whenever you mix enforced defaults with caller flexibility.
- **Static path limits and experimental flags:** Paths constructed dynamically at runtime resolve to `unknown`, and enforcing errors on undeclared paths requires enabling experimental `routeTypedFetch` and `strictRouteTypes`, which may change behavior in future releases.

Plain `useFetch` remains simpler for one-off calls to your own Nuxt server routes where global defaults and custom addons add unnecessary indirection. For shared third-party APIs or custom `$fetch` clients, however, an exported `createUseFetch` declaration keeps de-duplication, setup-context safety, and route typing aligned with the Nuxt compiler.

## Sources

- [Nuxt Documentation — `createUseFetch`](https://nuxt.com/docs/4.x/api/composables/create-use-fetch)
- [Nuxt Source — `packages/nuxt/src/app/composables/fetch.ts`](https://github.com/nuxt/nuxt/blob/main/packages/nuxt/src/app/composables/fetch.ts)
