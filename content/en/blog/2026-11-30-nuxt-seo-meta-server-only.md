---
title: "Nuxt pro tip: guard static useSeoMeta with import.meta.server and keep getters for what really changes"
description: "Most SEO tags never change after load. Run static useSeoMeta only on the server, keep reactive getters for real state, and know what you give up in the browser."
date: 2026-11-30
cover: /images/blog/2026-11-30-nuxt-seo-meta-server-only.svg
tags: [nuxt, pro-tip, seo, performance]
draft: false
---

Nothing stable and substantial shipped in the last 72 hours. Vue's newest entry is still the pre-release 3.6.0-rc.17, and the latest Nuxt post on the blog remains 4.7. Release candidates are not worth a write-up, so today is a Nuxt tip about metadata: how to stop paying client-side cost for tags that never change.

## The common mistake

Most pages call `useSeoMeta` once with a block of static strings: description, `robots`, `ogImage`, `twitterCard`. That works, but the same call also runs in the browser during hydration and on every client-side navigation to that page, building and registering head entries the crawler already received in the server HTML.

```vue
<script setup lang="ts">
// Runs on the server AND again in the browser
useSeoMeta({
    robots: "index, follow",
    description: "Static description that never changes",
    ogImage: "https://example.com/image.png",
    twitterCard: "summary_large_image",
});
</script>
```

The [`useSeoMeta` docs](https://nuxt.com/docs/4.x/api/composables/use-seo-meta) say most SEO tags don't need reactivity, because search engine crawlers mainly read the initial page load. They recommend a server-only guard for the static ones.

## The improved pattern

Wrap the static tags in `import.meta.server`, and keep only genuinely reactive tags outside it:

```vue
<script setup lang="ts">
if (import.meta.server) {
    useSeoMeta({
        robots: "index, follow",
        description: "Static description that does not need reactivity",
        ogImage: "https://example.com/image.png",
    });
}

const dynamicTitle = ref("My title");
useSeoMeta({
    title: () => dynamicTitle.value,
    ogTitle: () => dynamicTitle.value,
});
</script>
```

This is the example from the docs, and it splits the problem cleanly. Static values are resolved once, in SSR, where the output matters. Anything that depends on state uses a getter, which is the form the docs show for reactive values (a plain `ref` also works for a single value, as in `title`).

The docs also note that `useServerSeoMeta` is deprecated in favour of this approach, so if you have older code using it, the guard is the replacement.

## Why the default is wasteful

Each `useSeoMeta` call turns a flat object into head entries. On the server that is unavoidable: it is the whole point. In the browser, for a tag that cannot change, you are registering entries for a value that is already in the DOM. The cost per call is small. It adds up across layouts, components and pages that all declare their own tags, and it is code in the client bundle's hot path for navigation.

The guard has a second benefit: it makes intent explicit. A reader sees which tags are meant to be frozen at render time and which respond to state.

## Getters, refs and `titleTemplate`

The [SEO and meta guide](https://nuxt.com/docs/4.x/getting-started/seo-meta) states that reactivity works on all properties: a ref, computed, getter or reactive object. For `useHead`, a function that returns the whole object makes the entire object reactive, as the [`useHead` reference](https://nuxt.com/docs/4.x/api/composables/use-head) describes.

If you share a suffix across pages, set `titleTemplate` once. The guide gives two forms:

```ts
// String: %s is replaced with the page title
useHead({ titleTemplate: "%s - Site Title" });

// Function: receives the title chunk, full control
useHead({
    titleTemplate: (chunk) => (chunk ? `${chunk} - Site Title` : "Site Title"),
});
```

Per the guide, the function form cannot be set in `nuxt.config`, so put it in `app.vue` to apply to every page. It also documents `templateParams` for extra placeholders beyond `%s`:

```ts
useHead({
    titleTemplate: (chunk) => (chunk ? `${chunk} %separator %siteName` : "%siteName"),
    templateParams: { siteName: "Site Title", separator: "-" },
});
```

Combined with the guard, pages then only supply a title chunk, and everything else static comes from the server pass.

## Where static belongs

Not every static value needs a composable. The guide says `app.head` in `nuxt.config` is for static, site-wide defaults such as a fallback title, `lang` and the favicon, and that it cannot take reactive data. `definePageMeta` values are extracted at build time and so cannot be dynamic either. The guide's caveat list is blunt: for anything dynamic, use `useHead`.

A reasonable split:

- Site-wide constants: `app.head`.
- Per-page, never-changing tags: `useSeoMeta` inside `if (import.meta.server)`.
- Per-page, state-dependent tags: `useSeoMeta` or `useHead` with getters.
- User-supplied or untrusted data: `useHeadSafe`, which the `useHead` reference points to for exactly that case.

## Trade-offs and caveats

**The browser never sees the guarded tags.** This is my inference from how the guard works, not a statement in the docs: `import.meta.server` is false in the browser, so on a client-side navigation to the page the guarded call does not run. Anything that reads the live head after navigation, such as the tab's description-derived UI or a client-side analytics script that inspects meta tags, will not see those values. Crawlers and link-preview bots fetch the server HTML, so they are unaffected.

**Keep the title reactive.** The title is the tag users actually see change in the tab and in history entries, so leave it, and `ogTitle` if you want them aligned, outside the guard. The docs' own example does this.

**A hard navigation always has the tags.** The guard only matters for client-side transitions. If your site is mostly entered through search results, the first load is a server render and everything is present.

**Measure before you tidy everything.** The per-call saving is small. This is a hygiene change that makes sense when you are already touching metadata, not a performance win to promise. I have not benchmarked it, and the docs do not give numbers.

**One docs inconsistency.** The `useHead` page says the composable returns no value, but its own type signature returns an `ActiveHeadEntry` with `patch()` and `dispose()`. Check your installed Unhead version before relying on either.

## When the original pattern is still right

If a page can be reached and updated entirely on the client, or you have tooling that reads meta tags from the live DOM, keep the unguarded call. The same goes for tags that depend on route params or fetched data: those need getters, not a server-only guard. And if a page declares only two static tags, the guard is noise.

## Sources

- https://nuxt.com/docs/4.x/getting-started/seo-meta
- https://nuxt.com/docs/4.x/api/composables/use-seo-meta
- https://nuxt.com/docs/4.x/api/composables/use-head
- https://github.com/vuejs/core/releases
- https://nuxt.com/blog
- https://nextjs.org/blog
