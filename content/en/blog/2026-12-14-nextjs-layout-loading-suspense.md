---
title: "Next.js pro tip: isolate uncached reads in layout.js with Suspense, because loading.js sits below it"
description: "Because layout.js wraps loading.js, uncached reads in a layout block navigation or fail Cache Components builds unless isolated in their own Suspense boundary."
date: 2026-12-14
cover: /images/blog/2026-12-14-nextjs-layout-loading-suspense.svg
tags: [next.js, pro-tip, performance]
draft: false
---

Adding a `loading.tsx` file next to `layout.tsx` looks like it should cover the whole route segment with a skeleton while data loads. It does not. Any uncached or runtime read directly inside `layout.tsx` executes *outside* `loading.tsx`, blocking the navigation transition or failing the build under Cache Components.

## The common mistake

A typical dashboard segment needs the signed-in user or a theme cookie in the navigation chrome, so the layout reads `cookies()` or runs an uncached `fetch` at the top level before rendering `{children}`:

```tsx filename="app/dashboard/layout.tsx"
import { cookies } from 'next/headers'
import { getUser } from '@/app/lib/data'
import { UserName } from '@/app/ui/user-name'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const cookieStore = await cookies()
  const sessionId = cookieStore.get('session')?.value
  const user = await getUser(sessionId)

  return (
    <section>
      <nav>
        <UserName user={user.name} />
      </nav>
      <main>{children}</main>
    </section>
  )
}
```

Even if `app/dashboard/loading.tsx` exists right beside this file, navigating into `/dashboard` will not show that loading UI while `cookies()` and `getUser()` resolve.

## Why `loading.js` cannot catch layout reads

In the App Router component hierarchy documented in the [Next.js `layout.js` reference](https://nextjs.org/docs/app/api-reference/file-conventions/layout), `layout.js` is the outermost component of a route segment. It wraps `template.js`, `error.js`, `loading.js`, `not-found.js`, and `page.js` in that nesting order. Because `loading.js` only wraps the subtree below the layout—starting at `page.js`—it cannot provide a Suspense fallback for asynchronous work triggered inside `layout.js` itself.

The exact failure mode depends on whether Cache Components is enabled:

- **Without Cache Components:** Client navigation stalls until `DashboardLayout` finishes awaiting `cookies()` and `getUser()`. The `loading.js` fallback never appears during that wait.
- **With Cache Components:** Next.js treats `loading.js` as an ordinary `<Suspense>` boundary rather than a special prefetch marker. Any uncached fetch or runtime API call (`cookies()`, `headers()`) directly inside `layout.js` without its own `<Suspense>` wrapper triggers a build-time error instead of silently blocking at runtime.

There is a second architectural constraint here as well: layouts cannot pass props down to `children`. Fetching a full record in `layout.tsx` in the hope of sharing it with `page.tsx` does not work, so pulling extra page-level data into the layout only widens the blocking surface without saving work downstream.

## The improved pattern

Keep `layout.tsx` synchronous and free of uncached runtime reads, and push dynamic work into one of two places depending on where it renders.

### 1. Wrap layout-only dynamic UI in its own `<Suspense>` boundary

Move the `cookies()` / `fetch` call out of `DashboardLayout` into a dedicated Server Component (`DashboardNav`) and wrap only that component in `<Suspense>`:

```tsx filename="app/dashboard/dashboard-nav.tsx"
import { cookies } from 'next/headers'
import { getUser } from '@/app/lib/data'
import { UserName } from '@/app/ui/user-name'

export async function DashboardNav() {
  const cookieStore = await cookies()
  const sessionId = cookieStore.get('session')?.value
  const user = await getUser(sessionId)

  return (
    <nav>
      <UserName user={user.name} />
    </nav>
  )
}
```

```tsx filename="app/dashboard/layout.tsx"
import { Suspense } from 'react'
import { NavSkeleton } from './nav-skeleton'
import { DashboardNav } from './dashboard-nav'

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <section>
      <Suspense fallback={<NavSkeleton />}>
        <DashboardNav />
      </Suspense>
      <main>{children}</main>
    </section>
  )
}
```

With this structure, the static layout shell streams immediately, `NavSkeleton` fills the navigation slot until `DashboardNav` resolves, and `loading.tsx` handles streaming for `page.tsx` independently.

### 2. Move shared or page-driven fetches down to `page.tsx`

If the uncached data is primarily for the route content—or needed by both the navigation and the page—do not block the layout for it. Fetch it in `page.tsx` (covered automatically by `loading.tsx`) and in the `<Suspense>`-wrapped `DashboardNav`, relying on request deduplication so the upstream call runs once per render pass.

Next.js deduplicates matching `fetch` requests automatically. For database clients or custom async helpers that do not use `fetch`, wrap the function with React [`cache`](https://react.dev/reference/react/cache):

```tsx filename="app/lib/data.ts"
import { cache } from 'react'

export const getUser = cache(async (id: string) => {
  const res = await fetch(`https://example.com/users/${id}`)
  return res.json()
})
```

Both `DashboardNav` and `app/dashboard/page.tsx` can call `await getUser(id)` independently without double-fetching or requiring props to pass through `children`.

## Trade-offs and related layout caveats

Isolating layout data behind `<Suspense>` optimizes time-to-first-byte and navigation responsiveness, but introduces two trade-offs to manage explicitly:

1. **Skeleton sizing and layout shift:** Because `DashboardNav` swaps in after the static shell, `NavSkeleton` must match the rendered dimensions of the navigation chrome to avoid cumulative layout shift.
2. **Stale navigation state by design:** Remember that layouts do not re-render when navigating between sibling pages under the same layout; Next.js caches them on the client to avoid redundant server work. That is also why layouts cannot read `searchParams` or the current pathname directly. If your layout chrome depends on the active route or query string, push that UI into a Client Component using `usePathname` or `useSearchParams` rather than trying to compute it on the server inside `layout.tsx`.
3. **Multiple root layouts break soft navigation:** If you isolate distinct shells using multiple root layouts (via route groups or subdirectories without a top-level `app/layout.tsx`), navigating between them triggers a full page load rather than a client-side transition.

## When blocking the layout is still appropriate

If Cache Components is disabled and an entire subtree genuinely cannot display any meaningful shell before a runtime check completes—for instance, resolving a tenant theme or hard-gating access before rendering the surrounding frame—letting `layout.tsx` await that single check avoids flashing an unstyled shell followed by a sudden swap. Even then, keep the awaited work minimal and avoid bundling page-level fetches into the layout. Once you enable Cache Components, explicit `<Suspense>` boundaries around runtime reads inside layouts are mandatory regardless.

## Sources

- [Next.js `layout.js` API Reference](https://nextjs.org/docs/app/api-reference/file-conventions/layout)
- [React `cache` Reference](https://react.dev/reference/react/cache)
