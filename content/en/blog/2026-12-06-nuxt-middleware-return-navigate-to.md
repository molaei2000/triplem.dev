---
title: "Nuxt pro tip: return navigateTo from route middleware, and expect it to run twice on the first load"
description: "A route middleware that calls navigateTo without returning it does nothing useful. Learn the return contract, the server-plus-client double run, and redirect-loop guards."
date: 2026-12-06
cover: /images/blog/2026-12-06-nuxt-middleware-return-navigate-to.svg
tags: [nuxt, pro-tip, middleware]
draft: false
---

Nothing stable and substantial landed in the last 72 hours. Vue's newest builds are a 3.6 release candidate and a 3.5 patch, and the newest Nuxt release I could find is a 4.7 patch. None of that is worth an article, so today is a pro tip on route middleware, where three small mistakes account for most of the bugs: not returning the redirect, assuming the code only runs in the browser, and redirecting without a guard.

## The common mistake

An auth guard written the way you would write one in an Express handler or a vue-router `beforeEach` with `next()`:

```ts
// app/middleware/auth.ts
export default defineNuxtRouteMiddleware((to) => {
    const { loggedIn } = useUserSession();

    if (!loggedIn.value) {
        navigateTo("/login"); // result discarded
    }

    // falls through: the original navigation continues
});
```

The [route middleware docs](https://nuxt.com/docs/4.x/directory-structure/app/middleware) are explicit that middleware has no `next()` argument: you redirect or cancel by _returning_ a value, and returning nothing lets the navigation continue. The [`navigateTo` docs](https://nuxt.com/docs/4.x/api/utils/navigate-to) repeat the point: always `await` or `return` its result, and in route middleware you must return it, otherwise you may see unexpected behaviour.

The code above is the failure mode: the guard looks right in review, yet the function returns nothing, which the docs define as "let the navigation continue". Check the behaviour in your own app before trusting it, because the docs only promise "unexpected behavior".

## The improved pattern

Return one of the three outcomes the docs list: nothing, `navigateTo(...)`, or `abortNavigation(...)`.

```ts
// app/middleware/auth.ts
export default defineNuxtRouteMiddleware((to) => {
    const { loggedIn } = useUserSession();

    if (!loggedIn.value) {
        return navigateTo({ path: "/login", query: { redirect: to.fullPath } });
    }
});
```

Per the docs, `navigateTo` on the server answers with a redirect whose status is `redirectCode` (default `302`), and on the client it pushes the new route into Vue Router unless you pass `replace: true`. Pass `redirectCode: 301` only for permanent moves.

`abortNavigation()` is the other exit. It stops the navigation, and `abortNavigation(error)` rejects it with an error, which is the right choice when the answer is "403" rather than "go somewhere else":

```ts
export default defineNuxtRouteMiddleware((to) => {
    if (to.params.id === "1") {
        return abortNavigation(createError({ statusCode: 403, statusMessage: "Forbidden" }));
    }
});
```

The docs also say other vue-router return values may work today but could break in future versions, so stick to these helpers.

## It runs on the server, then again on the client

The second thing to internalize: for server-rendered or generated sites, middleware on the initial page runs during the server render and then again on the client during hydration. Two consequences follow.

**Side effects run twice.** An analytics ping, a counter increment or a fetch that mutates something inside middleware will fire once per side on the first load. If the work belongs to only one side, the docs name the guards: `import.meta.server`, `import.meta.client`, or `nuxtApp.isHydrating` combined with `nuxtApp.payload.serverRendered`.

```ts
export default defineNuxtRouteMiddleware(() => {
    if (import.meta.server) return; // skip the SSR pass

    // client-only check, e.g. something that reads localStorage
});
```

Be careful with that early return for guards that protect content, though. Skipping the server pass means the server renders the protected page and the redirect only happens after hydration. For authorization, run the check on both sides and make sure the data it reads (a session cookie, for example) is available on the server.

**Error pages run middleware too.** The docs note that an error page is a separate page load, so middleware runs again even after a server error. If your middleware redirects unauthenticated users, it can fight with the error page it just landed on. `useError` tells you whether an error is currently being handled, so you can bail out early.

## Use `to` and `from`, not `useRoute()`

Inside middleware, the docs advise reading the route from the `to` and `from` arguments and say `useRoute()` is unreliable there. The same warning applies to composables that call `useRoute()` internally; pass the route in as an argument instead.

## Guard against redirect loops

The docs recommend checking `to.path` before redirecting. A guard that sends everyone to `/login` also runs when the target _is_ `/login`:

```ts
export default defineNuxtRouteMiddleware((to) => {
    const { loggedIn } = useUserSession();

    if (!loggedIn.value && to.path !== "/login") {
        return navigateTo("/login");
    }
});
```

Without the `to.path` check, the redirect triggers the middleware again, which redirects again.

## Ordering and scope

A few rules that decide where a guard belongs, all from the middleware docs:

- Global middleware (`*.global.ts`) runs on every route change, alphabetically by filename. Page middleware runs afterwards, in array order.
- To control the order of global middleware, prefix the filenames with zero-padded numbers: `01.setup.global.ts`, `02.analytics.global.ts`. Names sort as strings, so `10.` would come before `2.`.
- Named middleware is loaded asynchronously when a page references it through `definePageMeta({ middleware: "auth" })`. Names are normalized to kebab-case, and only top-level files, or `index` files in subdirectories, are registered.
- The `pages:extend` hook can set `page.meta.middleware` and, if it does, that overrides what the page declared in `definePageMeta`.

Prefer named middleware attached to the pages that need it over a global guard full of path checks. A global file that begins with `if (to.path.startsWith(...))` is a route rule in disguise, and it runs on every navigation.

## Trade-offs and when the original is fine

- Calling `navigateTo` inside a component's `<script setup>` is a different case. The docs note it does not stop the rest of the script from running unless `experimental.navigateToEarlyReturn` is enabled, so `await` it and return from your own code path.
- `navigateTo` cannot be used in Nitro routes; the docs point to h3's `sendRedirect` there. A route middleware is not a security boundary for your API: protect the server routes separately.
- External URLs throw unless you pass `external: true`. That is a feature when the target comes from a query parameter: validate a `redirect` value before handing it over, or you have built an open redirect.
- Middleware that does no redirect and only reads state, such as setting a layout or a flag, does not need to return anything. The bug is specific to code that intends to redirect.

## Sources

- [Route middleware (Nuxt docs)](https://nuxt.com/docs/4.x/directory-structure/app/middleware)
- [navigateTo (Nuxt docs)](https://nuxt.com/docs/4.x/api/utils/navigate-to)
- [vuejs/core releases](https://github.com/vuejs/core/releases)
- [nuxt/nuxt releases](https://github.com/nuxt/nuxt/releases)
