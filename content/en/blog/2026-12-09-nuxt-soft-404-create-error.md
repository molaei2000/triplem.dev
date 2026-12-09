---
title: "Nuxt pro tip: throw createError after useFetch, or a missing record renders as a normal page"
description: "A useFetch that returns null does not make Nuxt respond with a 404. Throw createError after the fetch, mind fatal and ssrErrorBoundary, and verify the status."
date: 2026-12-09
cover: /images/blog/2026-12-09-nuxt-soft-404-create-error.svg
tags: [nuxt, pro-tip, error-handling, seo]
draft: false
---

Nothing stable and substantive landed in the last 72 hours. The [Vue releases page](https://github.com/vuejs/core/releases) shows a 3.6.0 release candidate and a 3.5 patch, the [Vite releases page](https://github.com/vitejs/vite/releases) shows patches after 8.4.0, and the [Node.js December security post](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases) is still a pre-announcement with no CVE details or fixed versions. So today is a Nuxt tip about a failure that is easy to ship and hard to notice: the soft 404.

## The common mistake

A dynamic page asks the API for a record. The API answers, but the record does not exist, so `data` is `null`. The page template guards against that with `v-if`, and the visitor sees an empty state.

```vue
<!-- pages/movies/[slug].vue -->
<script setup lang="ts">
const route = useRoute();
const { data: movie } = await useFetch(`/api/movies/${route.params.slug}`);
</script>

<template>
    <article v-if="movie">
        <h1>{{ movie.title }}</h1>
    </article>
    <p v-else>Movie not found.</p>
</template>
```

Nothing here tells Nuxt that the request failed. The page renders as a regular page, with the response status of a regular page, a normal `<title>`, and canonical and structured-data tags that come from whatever your fallback state emits. A crawler sees a document that looks like content. Over time, every mistyped or deleted URL becomes an indexable page that says "not found" in a 200 response.

## Why it happens

`useFetch` and `useAsyncData` do not throw. Per the [error handling docs](https://nuxt.com/docs/4.x/getting-started/error-handling), failures come back in `error` rather than being thrown, which is also why `<NuxtErrorBoundary>` does not intercept them. And an empty result is not even a failure: the API may legitimately answer `200` with `null`, or your handler may return `404`, which then lands in `error.value`. In both cases the setup function keeps running unless you stop it.

Rendering and status are separate decisions. The template decides what to draw; only an error escalated through Nuxt's error machinery decides that the response is an error response.

## The fix: throw after the fetch

The pattern from the [error handling docs](https://nuxt.com/docs/4.x/getting-started/error-handling) is to check the result in `setup` and throw `createError`:

```vue
<script setup lang="ts">
const route = useRoute();
const { data: movie } = await useFetch(`/api/movies/${route.params.slug}`);

if (!movie.value) {
    throw createError({
        status: 404,
        statusText: "Page Not Found",
    });
}
</script>
```

On the server, a thrown `createError` triggers the full-screen error page, which is rendered by `error.vue` if you have one and which `clearError` can dismiss on the client. `statusText` should be short and HTTP-compliant; put longer descriptions in `message`. The [`createError` reference](https://nuxt.com/docs/4.x/api/utils/create-error) lists `status`, `statusText`, `message`, `data`, `cause`, `fatal`, `name` and `stack` as the accepted fields, and says a plain string becomes the `message` with `status` defaulting to 500.

Two details worth knowing:

- The check must run after the `await`. Throwing before the data exists tests nothing.
- If the API itself answered with an error, it lands in `error.value` and `movie.value` is empty, so the same guard covers it. Pass the original error as `cause`:

```ts
const { data: movie, error } = await useFetch(`/api/movies/${route.params.slug}`);

if (!movie.value) {
    throw createError({
        status: 404,
        statusText: "Page Not Found",
        cause: error.value ?? undefined,
    });
}
```

`cause` is kept and shown on the error page in development, and in production the docs say causes are never included in error responses or the error page payload. That makes it a safe place for debugging context. Don't put dynamic user input into `message`; the docs call that out as a security risk for API routes.

## fatal, client navigation and the error page

On the server the throw is always an error page. On the client it behaves differently: a thrown `createError` is non-fatal by default and you are expected to handle it yourself. Set `fatal: true` to force the full-screen error page. In practice, for a client-side navigation to a missing record, decide which you want:

```ts
throw createError({ status: 404, statusText: "Not Found", fatal: true });
```

If you leave `fatal` off during client navigation, the visitor can stay on the previous page with the error handled by your own code, which is sometimes the better UX for a failed in-app action but rarely for a missing page.

Clearing the error is explicit. `clearError({ redirect: "/" })` clears it and optionally navigates to a safe path. The docs add one caveat: if a plugin threw, it will not run again until the error is cleared, so check for plugin-provided values before relying on them in `error.vue`.

## The caveat: ssrErrorBoundary changes the status

If you use `<NuxtErrorBoundary>` around the part of the page that does the fetching, remember how the [error handling docs](https://nuxt.com/docs/4.x/getting-started/error-handling) describe `experimental.ssrErrorBoundary`. When it is enabled, which is the default once `compatibilityVersion` is `5`, the `#error` slot renders into the HTML response with a `200` status, and the client hydrates into the same state. That is the right tool for a widget that may fail, and the wrong tool for the main resource of a page. The boundary also does not catch `showError` calls, errors in route middleware or navigation, or `useFetch` and `useAsyncData` failures.

So the split is:

| Situation                                   | Tool                                           |
| ------------------------------------------- | ---------------------------------------------- |
| The page's own record does not exist        | `throw createError` in `setup`, outside any boundary |
| A secondary widget fails                    | `<NuxtErrorBoundary>` with an `#error` slot    |
| Redirect away from a gone resource          | `navigateTo` in middleware, not an error       |

## Trade-offs

- The throw replaces the whole page with the error page. If you want to keep the layout and only swap the content, handle it in `error.vue` rather than in a boundary around the data fetch.
- Each dynamic page now needs the guard. If you have many, extract a small composable that wraps `useFetch` and throws, instead of repeating the check.
- The docs do not state which HTTP status the full-screen error page itself returns, so do not assume. Verify it on your deployment.

## Verify it

Do not trust the browser; look at the response:

```bash
curl -I http://localhost:3000/movies/does-not-exist
```

Check the status line of a missing URL and of a valid one, once in dev and once against the production build behind your proxy. For a real site, also confirm that error pages are not in your sitemap and that they do not emit a canonical pointing at themselves.

## When the original pattern is fine

Showing an empty state without an error is correct when the absence is expected and the URL is legitimate: a search page with no results, a filtered list that is empty, or an optional section of a larger page. The rule is about URLs that identify a single resource. If the URL names it and it does not exist, the response should say so.

## Sources

- [Nuxt docs: Error Handling](https://nuxt.com/docs/4.x/getting-started/error-handling)
- [Nuxt docs: createError](https://nuxt.com/docs/4.x/api/utils/create-error)
- [Vue core releases](https://github.com/vuejs/core/releases)
- [Vite releases](https://github.com/vitejs/vite/releases)
- [Node.js: December 2026 security releases (pre-announcement)](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)
