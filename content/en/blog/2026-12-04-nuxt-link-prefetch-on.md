---
title: "Nuxt pro tip: NuxtLink prefetches on visibility by default, so switch long link lists to prefetchOn interaction"
description: "NuxtLink prefetches every link that scrolls into view. Learn how prefetchOn, noPrefetch and experimental.defaults.nuxtLink cut speculative requests on link-heavy pages."
date: 2026-12-04
cover: /images/blog/2026-12-04-nuxt-link-prefetch-on.svg
tags: [nuxt, pro-tip, performance]
draft: false
---

Nothing stable and substantial landed in the last 72 hours. Vue's newest build is still a 3.6 release candidate, the newest stable Vue release is a patch, and Node's December security release is so far only a pre-announcement without fixed versions or CVE details. None of that is worth an article yet, so today's post is a pro tip on a default most Nuxt apps never revisit: when `NuxtLink` prefetches.

## The common mistake

You render a long list of links: a blog index, a docs sidebar, a footer sitemap, a product grid. Every `<NuxtLink>` is prefetched as soon as it enters the viewport, because that is the default. The [NuxtLink docs](https://nuxt.com/docs/4.x/api/components/nuxt-link) say `prefetch` defaults to `true` and `prefetchOn` defaults to `'visibility'`, which uses the Intersection Observer API. What gets prefetched is middleware, layouts and, with payload extraction, the payload of the target route.

```vue
<template>
    <ul>
        <!-- Every row that scrolls into view starts a prefetch -->
        <li v-for="post in posts" :key="post.path">
            <NuxtLink :to="post.path">{{ post.title }}</NuxtLink>
        </li>
    </ul>
</template>
```

On a short navigation bar that is fine, even desirable. On a list of 50 or 200 links the visitor scrolls past, you are spending bandwidth and idle time on destinations they will never open. Nothing breaks, and that is why it goes unnoticed: the cost shows up as extra requests in the Network panel and as work on a phone's data plan, not as an error.

## The improved pattern

`prefetchOn` accepts `'visibility'`, `'interaction'` or an object form. With `'interaction'`, the component listens for `pointerenter` and `focus`, so the prefetch starts when the user hovers or tabs to the link rather than when it merely scrolls by.

```vue
<template>
    <ul>
        <li v-for="post in posts" :key="post.path">
            <NuxtLink :to="post.path" prefetch-on="interaction">
                {{ post.title }}
            </NuxtLink>
        </li>
    </ul>
</template>
```

The docs also describe the object form, `{ interaction: true, visibility: true }`, and explicitly advise against enabling both triggers because it can prefetch redundantly. Pick one per link.

To opt a single link out entirely, use `no-prefetch`, or `:prefetch="false"`:

```vue
<NuxtLink to="/archive/2014" no-prefetch>2014 archive</NuxtLink>
```

`prefetchOn` has been available since Nuxt 3.13.0, so it is safe on any current Nuxt 4 app.

## Set the policy once

Repeating the prop on every link is how it gets forgotten. The docs show an app-wide default under `experimental.defaults.nuxtLink`. The documented defaults are `prefetch: true`, `prefetchOn: { visibility: true }` and an undefined `prefetchedClass`:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
    experimental: {
        defaults: {
            nuxtLink: {
                prefetchOn: { interaction: true },
            },
        },
    },
});
```

I would not copy this blindly. Hover-triggered prefetching starts later than visibility-triggered prefetching, so the click can land before the payload is ready on the very routes where visibility would have won. A better split keeps visibility for a handful of high-probability links (primary nav, the obvious next step in a flow) and moves bulk lists to interaction.

You can encode that split without touching `nuxt.config.ts`. The docs describe `defineNuxtLink`, which builds a component with its own prefetch defaults from a file under `app/components/`:

```ts
// app/components/ListLink.ts
export default defineNuxtLink({
    componentName: "ListLink",
    prefetchOn: "interaction",
});
```

Now `<ListLink to="/blog/x">` is the explicit "do not prefetch on scroll" link, and `<NuxtLink>` keeps the framework default. The name tells a reviewer what the policy is, which a bare prop on one of fifty links does not.

## Custom links need the slot

If you use the `custom` prop to render your own anchor, `prefetch`, `prefetchOn` and `prefetchedClass` do not attach handlers for you. The slot exposes `prefetch` and `shouldPrefetch`, and you wire the triggers yourself:

```vue
<NuxtLink v-slot="{ href, navigate, prefetch, shouldPrefetch }" to="/about" custom>
    <a
        :href="href"
        @click="navigate"
        @pointerenter="shouldPrefetch('interaction') && prefetch()"
        @focus="shouldPrefetch('interaction') && prefetch()"
    >
        About
    </a>
</NuxtLink>
```

This is a quiet failure mode: wrap a design-system anchor in `custom`, set `prefetch-on="interaction"`, and nothing prefetches at all, because no handler ever calls `prefetch()`. Check the Network panel after you convert a link.

## Related options worth knowing

- `prefetchedClass` adds a class to links that have been prefetched. It is mainly useful for verifying behaviour: style it with an outline in development and you can see which links fired.
- `experimental.prefetchPreloadTags` is off by default. When enabled, it forwards `<link rel="preload">` hints from a prefetched destination into the current document, downgrading them to `rel="prefetch"` except for `as="image"` hints, which stay as `preload`. Test it before shipping: it changes what the current page asks the browser to fetch.
- `experimental.crossOriginPrefetch: true` enables cross-origin prefetch through the Speculation Rules API. The docs do not state a default, and it affects other origins, so treat it as a deliberate decision rather than a tuning knob.

## Trade-offs and when the default is right

The default exists because it makes navigation feel instant. Nuxt only does this work when the browser is idle and skips it when the connection is offline or on 2g, so the cost is already bounded. Keep visibility prefetching when:

- the page has a few links and most visitors follow one of them;
- the destination payload is small or already cached;
- you care more about perceived navigation speed than about request count.

Switch to interaction when the page has many links with a low click-through rate each, when you measure that speculative requests compete with something you care about, or when users are often on metered connections. Disable with `no-prefetch` for destinations that are expensive, personalised, or rarely visited.

Two caveats. First, this is a judgement about your traffic, not a universal win: measure prefetch requests against click-through before and after the change, in the Network panel and in your own analytics. Second, the docs note that the `experimental.defaults` options may move later, for example into `app.config` or the `app/` directory, so keep the policy in one place and re-check it when you upgrade.

## Sources

- [NuxtLink component documentation](https://nuxt.com/docs/4.x/api/components/nuxt-link)
- [Nuxt experimental features guide](https://nuxt.com/docs/4.x/guide/going-further/experimental-features)
- [Node.js December 2026 security releases (pre-announcement)](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)
- [Vue core GitHub releases](https://github.com/vuejs/core/releases)
