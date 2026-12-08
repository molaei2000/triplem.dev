---
title: "Next.js pro tip: wrap useSearchParams in the smallest Suspense boundary, or the page falls back to client rendering"
description: "In a prerendered Next.js route, useSearchParams client-renders everything up to the nearest Suspense boundary. Scope the boundary tightly, or opt in to dynamic rendering."
date: 2026-12-08
cover: /images/blog/2026-12-08-nextjs-use-search-params-suspense.svg
tags: [next.js, pro-tip, performance]
draft: false
---

`useSearchParams` looks like a harmless read of the URL. In a prerendered route it is not. The server cannot know the query string when it builds the static shell, so the hook changes how much of your page ships as HTML. A search box placed at the top of a layout can quietly turn a static page into one that stays blank until JavaScript loads.

I checked this against the current [`useSearchParams` reference](https://nextjs.org/docs/app/api-reference/functions/use-search-params), last updated 2026-10-19, and the [missing-Suspense error page](https://nextjs.org/docs/messages/missing-suspense-with-csr-bailout).

## The problematic pattern

```tsx title="app/dashboard/page.tsx"
import { SearchBar } from "./search-bar";
import { ProjectList } from "./project-list";

export default function Page() {
    return (
        <>
            <SearchBar />
            <h1>Dashboard</h1>
            <ProjectList />
        </>
    );
}
```

```tsx title="app/dashboard/search-bar.tsx"
"use client";

import { useSearchParams } from "next/navigation";

export function SearchBar() {
    const search = useSearchParams().get("search");
    return <input defaultValue={search ?? ""} placeholder="Search projects" />;
}
```

Two things can go wrong here, and they look different.

**In production, the build may fail.** The docs say a static page that calls `useSearchParams` from a Client Component must sit inside a `Suspense` boundary. Otherwise `next build` fails with the "Missing Suspense boundary with useSearchParams" error.

**In development, you will not notice.** The docs note that routes render on demand in dev, so the hook does not suspend and things appear to work without `Suspense`. The first signal is often a red CI build.

## Why it behaves this way

For a prerendered route, the docs say a `useSearchParams` call causes the Client Component tree *up to the closest `Suspense` boundary* to be client-side rendered. The error page puts the cost bluntly: without a boundary, the whole page opts into client-side rendering, which "could cause your page to be blank until the client-side JavaScript has loaded".

So the nearest boundary decides how much of the page you lose. A boundary around one input costs you one input. No boundary, or one very high up, costs you the page. That is a Core Web Vitals problem as well as a correctness one, because the static HTML that should carry your LCP element is not there.

## The improved pattern

Isolate the hook in the smallest Client Component, and wrap that component, not the page.

```tsx title="app/dashboard/search-bar.tsx"
"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

function Search() {
    const search = useSearchParams().get("search");
    return <input defaultValue={search ?? ""} placeholder="Search projects" />;
}

export function SearchBar() {
    return (
        <Suspense fallback={<input disabled placeholder="Search projects" />}>
            <Search />
        </Suspense>
    );
}
```

Now the heading and the list are prerendered and arrive in the initial HTML. The fallback is the server-rendered placeholder, and the real input replaces it when the value is available during hydration. The docs recommend this exact shape: it lets any Client Components above the boundary be prerendered and sent as part of the initial HTML.

Make the fallback match the final layout. A fallback that is a different height from the input becomes a layout shift when it swaps.

## Three alternatives, and when each wins

### 1. Read `searchParams` in the Page instead

If the page is a Server Component and the data depends on the query, the docs suggest reading the Page's `searchParams` prop and passing values down by props to any Server or Client Component. Note that this makes the route dynamic, because the value is request data.

```tsx title="app/dashboard/page.tsx"
export default async function Page({
    searchParams,
}: {
    searchParams: Promise<{ search?: string }>;
}) {
    const { search } = await searchParams;
    return <ProjectList search={search} />;
}
```

Layouts are different: they do not receive `searchParams`, because a shared layout is not re-rendered on navigation and the value could go stale. For a layout-level widget, `useSearchParams` in a Client Component is the supported route.

### 2. Pass the promise and unwrap it with `use()`

A Server Component Page can hand the `searchParams` promise to a Client Component, which unwraps it with React's `use()`. This suspends, so the Client Component still needs a `Suspense` boundary. It suits the case where you want the value without importing `next/navigation`, for example in a component that is also rendered elsewhere.

### 3. Make the route dynamic on purpose

If the page genuinely depends on the request, say so. The docs recommend awaiting `connection()` in a Server Component first. That excludes everything below it from prerendering, and `useSearchParams` is then available during the initial server render of the Client Component.

```tsx title="app/dashboard/page.tsx"
import { connection } from "next/server";
import { SearchBar } from "./search-bar";

export default async function Page() {
    await connection();
    return <SearchBar />;
}
```

The docs say to prefer `connection()` over the older `export const dynamic = "force-dynamic"`, since it ties dynamic rendering to the incoming request. Be aware of the cost: you give up the static shell for everything below that call, so do it low in the tree.

## Trade-offs and caveats

- **Cache Components change the rule.** With [Cache Components](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents), the docs say the boundary is client-rendered only when the rest of the route is prerendered. If any component on the route reads request data such as `cookies()`, the boundary renders on the server at request time with the real search params. The same hook can therefore behave differently after a seemingly unrelated change elsewhere on the page.
- **The fallback is what crawlers and slow devices see first.** Do not put content that matters for SEO inside a client-only boundary.
- **`console.log` will not run on the server for the boundary.** In the prerender case, the docs' own example notes the value is not logged during prerendering. Do not rely on server-side side effects there.
- **Debugging.** When the build error does not tell you which component is responsible, the error page documents `next build --debug-prerender`, which gives unminified stack traces with source maps.
- **Do not disable the check.** The `missingSuspenseWithCSRBailout` option only applies to Next.js 14.x and is documented as going away. On current versions, fix the structure instead.

## When the original pattern is fine

If the route is already dynamic, because it awaits `connection()` or reads `cookies()` in a Server Component above it, an unwrapped Client Component using `useSearchParams` is rendered on the server with the real params. For a small internal tool that never needs a static shell, that is a legitimate choice. Just make it a choice rather than an accident, because the failure mode when someone later makes the route static is a broken build, and in development you will not see it coming.

## Sources

- [useSearchParams, Next.js docs](https://nextjs.org/docs/app/api-reference/functions/use-search-params)
- [Missing Suspense boundary with useSearchParams, Next.js docs](https://nextjs.org/docs/messages/missing-suspense-with-csr-bailout)
