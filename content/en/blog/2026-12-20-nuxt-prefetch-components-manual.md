---
title: "Nuxt Pro Tip: Manually prefetch global async components to eliminate layout shift"
description: "Learn how to use Nuxt's prefetchComponents utility to manually download global async components in the background before they render."
date: 2026-12-20
cover: /images/blog/2026-12-20-nuxt-prefetch-components-manual.svg
tags: [nuxt, pro-tip, performance]
draft: false
---

In large-scale Nuxt applications, lazy-loaded components and globally registered async modules help reduce initial bundle sizes. However, waiting to fetch a heavy component's chunk right when user interaction or conditional logic triggers its display can introduce noticeable layout shifts, skeleton flicker, or frame drops. Nuxt provides utilities like `prefetchComponents` to take manual control of when component code enters the browser cache.

### The Problem: Reactive Triggers and Network Waterfalls

When a component is registered globally as an async component, Nuxt typically defers downloading its chunk until the template actually attempts to render it. If a user toggles an advanced modal, expands a complex accordion, or switches tabs, the conditional `v-if` evaluates to `true`, forcing the browser to discover the dependency, issue a network request, parse the module, and finally render. 

On slower networks or under heavy main-thread contention, this delay degrades Core Web Vitals—specifically Interaction to Next Paint (INP) or Cumulative Layout Shift (CLS) if placeholder heights fail to match the incoming DOM tree.

### The Improved Pattern: Manual Background Fetching

You can anticipate user intent by calling `prefetchComponents` ahead of time. This downloads and caches the component's code in the background without forcing an immediate render, enabling instant execution when the user ultimately requests it.

```vue
<script setup lang="ts">
import { onMounted } from 'vue'

// Prefetch a single heavy global component when the parent view mounts
onMounted(async () => {
  await prefetchComponents('MyHeavyModalComponent')
})

const showModal = ref(false)
</script>

<template>
  <div>
    <button @click="showModal = true">Open Advanced Settings</button>
    
    <!-- Renders instantly from cache when toggled -->
    <LazyMyHeavyModalComponent v-if="showModal" @close="showModal = false" />
  </div>
</template>
```

You can also pass an array of component names if you need to preload multiple registered modules in parallel:

```ts
// Prefetch a batch of anticipated components
await prefetchComponents([
  'AnalyticsChartsPanel',
  'ExportDataDialog'
])
```

### Important Caveats and Trade-offs

1. **Current Implementation Details**: As noted in official documentation, the current underlying implementation of `prefetchComponents` behaves identically to `preloadComponents`. It actively preloads components rather than just low-priority prefetching. Be mindful of bandwidth overhead when targeting mobile devices or metered connections.
2. **Server-Side Execution**: On the server, `prefetchComponents` has no effect. The utility is designed exclusively for client-side execution where background fetching over idle network threads makes sense.
3. **PascalCase Requirement**: You must provide the exact Pascal-cased name of the component as it was registered globally in your Nuxt application. Passing incorrect casing will fail to locate the target module.
4. **Over-fetching Risk**: Avoid indiscriminate prefetching of every component in your layout. Prefetching modules that users rarely visit wastes client bandwidth and contends with critical asset delivery. Reserve this pattern for high-probability interaction paths, such as dashboard drawers, wizard steps, or frequently accessed interactive overlays.

## Sources

- [Nuxt Documentation - prefetchComponents](https://nuxt.com/docs/4.x/api/utils/prefetch-components)
