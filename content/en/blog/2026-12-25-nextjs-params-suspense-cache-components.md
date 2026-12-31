---
title: "Next.js pro tip: where you await params relative to Suspense decides whether layouts prerender and unlisted routes cache"
description: "In Next.js Cache Components, awaiting params inside or outside Suspense and loading.tsx controls whether layouts prerender and unlisted paths cache with ISR."
date: 2026-12-25
cover: /images/blog/2026-12-25-nextjs-params-suspense-cache-components.svg
tags: [next.js, pro-tip, caching, performance]
draft: false
---

Next.js 16 removed synchronous access to `params`, turning `await params` (or React's `use(params)` in Client Components) into a mechanical migration step across layouts, pages, route handlers, and `generateMetadata`. Treating it as pure syntax is where teams get bitten when Cache Components are enabled.

According to the [Next.js Dynamic Route Segments documentation](https://nextjs.org/docs/app/api-reference/file-conventions/dynamic-routes), the exact line where you unwrap the `params` promise relative to `<Suspense>` and `loading.tsx` reverses behavior depending on whether the segment exports `generateStaticParams`:

- **Without `generateStaticParams` (and in layouts):** awaiting `params` at the top level blocks prerendering. You must push `params` resolution inside a `<Suspense>` boundary.
- **With `generateStaticParams` (and `partialPrefetching` off):** wrapping `await params` inside a `<Suspense>` boundary—including an implicit one from `loading.tsx` in the same segment or a parent—breaks ISR caching for unlisted paths.

Getting this backwards either collapses your static shell at build time or pins unlisted routes to a shared loading fallback on every request.

## Why params placement matters under Cache Components

In the App Router with Cache Components, `params` is a Promise whose status at build time depends on route configuration. When `generateStaticParams` is absent, Next.js has no sample values during prerendering, so `params` is treated as runtime data. Accessing it outside `<Suspense>` fails static shell generation or prevents a layout from prerendering.

When `generateStaticParams` is present, Next.js prerenders the listed sample paths at build time and renders unlisted paths on demand. With `partialPrefetching` disabled, caching those unlisted paths via ISR requires Next.js to resolve `slug` before entering a `<Suspense>` boundary.

## Without generateStaticParams: push params below Suspense

A common mistake in shared layouts or fully dynamic pages is awaiting `params` right at the top of the component function:

```tsx
// Problematic: top-level await prevents the layout from being prerendered
export default async function BlogLayout({
  children,
  params,
}: LayoutProps<'/blog/[slug]'>) {
  const { slug } = await params

  return (
    <div>
      <header>Section: {slug}</header>
      <main>{children}</main>
    </div>
  )
}
```

Because `params` is runtime data without `generateStaticParams`, awaiting it at the top level of `BlogLayout` stops Next.js from prerendering the layout shell. On a page without `generateStaticParams`, the same top-level `await` leaves runtime param access without a fallback boundary.

Instead, keep the outer layout or page synchronous, forward the unawaited `params` promise across a `<Suspense>` boundary, and unwrap it inside the suspended child:

```tsx
import { Suspense } from 'react'

export default function Page({ params }: PageProps<'/blog/[slug]'>) {
  return (
    <div>
      <h1>Blog Post</h1>
      <Suspense fallback={<div>Loading...</div>}>
        {params.then(({ slug }) => (
          <Content slug={slug} />
        ))}
      </Suspense>
    </div>
  )
}

async function Content({ slug }: { slug: string }) {
  const res = await fetch(`https://api.vercel.app/blog/${slug}`)
  const post = await res.json()

  return (
    <article>
      <h2>{post.title}</h2>
      <p>{post.content}</p>
    </article>
  )
}
```

For page-level fallbacks without `generateStaticParams`, `loading.tsx` creates the `<Suspense>` boundary automatically. In layouts, passing the `params` promise down to a child wrapped in `<Suspense>` keeps the surrounding layout shell prerenderable at build time.

In Client Components, you can read the prop directly with React's `use(params)` or call `useParams()` deeper in the client tree. TypeScript helpers—`PageProps<'/route'>`, `LayoutProps<'/route'>`, and `RouteContext<'/route'>`—type `params` values as `string`, `string[]` for catch-all segments (`[...slug]`), or `string[] | undefined` for optional catch-all segments (`[[...slug]]`). When only a fixed set of values is valid (such as `[locale]`), narrow the type at runtime with an assertion function that calls `notFound()`.

## With generateStaticParams: keep await params outside Suspense and loading.tsx

Once you add `generateStaticParams`, the placement rule flips. If you wrap the `params` read in `<Suspense>`—or leave a `loading.tsx` file in the current segment or any parent segment—unlisted routes stop caching as full pages:

```tsx
import { Suspense } from 'react'

export async function generateStaticParams() {
  return [{ slug: '1' }, { slug: '2' }, { slug: '3' }]
}

// Problematic (with partialPrefetching off):
// Even though getPost uses 'use cache', wrapping params.then(...) in <Suspense>
// (or having a loading.tsx in this/parent segment) causes Next.js to keep
// serving the shared fallback for unlisted paths like /blog/4 on every request.
export default function Page({ params }: PageProps<'/blog/[slug]'>) {
  return (
    <div>
      <h1>Blog Post</h1>
      <Suspense fallback={<div>Loading...</div>}>
        {params.then(({ slug }) => (
          <Content slug={slug} />
        ))}
      </Suspense>
    </div>
  )
}
```

Even when `Content` calls a `'use cache'` helper like `getPost(slug)`, Next.js keeps serving the shared fallback UI on every visit to `/blog/4` because the `params` read sits inside a `<Suspense>` boundary.

To cache unlisted paths with ISR when `partialPrefetching` is off, await `params` directly in `Page` outside every `<Suspense>` boundary (and ensure no `loading.tsx` wraps that segment or its ancestors):

```tsx
export async function generateStaticParams() {
  return [{ slug: '1' }, { slug: '2' }, { slug: '3' }]
}

export default async function Page({ params }: PageProps<'/blog/[slug]'>) {
  const { slug } = await params

  return (
    <div>
      <h1>Blog Post</h1>
      <Content slug={slug} />
    </div>
  )
}

async function Content({ slug }: { slug: string }) {
  const post = await getPost(slug)
  return (
    <article>
      <h2>{post.title}</h2>
      <p>{post.content}</p>
    </article>
  )
}

async function getPost(slug: string) {
  'use cache'
  const res = await fetch(`https://api.vercel.app/blog/${slug}`)
  return res.json()
}
```

With `await params` outside `<Suspense>`, `/blog/1`, `/blog/2`, and `/blog/3` are prerendered at build time. The first request for `/blog/4` waits for Next.js to render the page, and subsequent requests reuse the cached page.

## Isolate per-request branches, not params

Real routes often mix cached public slugs with authenticated or cookie-dependent variants. Awaiting `params` at the top of `Page` does not force you to give up `<Suspense>` for truly dynamic branches—it just means the boundary belongs around the branch, not around `params`:

```tsx
import { Suspense } from 'react'
import { cookies } from 'next/headers'

export async function generateStaticParams() {
  return [{ slug: 'public-post' }, { slug: 'hello-world' }]
}

export default async function Page({ params }: PageProps<'/blog/[slug]'>) {
  const { slug } = await params

  if (slug.startsWith('private-')) {
    return (
      <Suspense fallback={<div>Loading...</div>}>
        <PrivatePost slug={slug} />
      </Suspense>
    )
  }

  return <PublicPost slug={slug} />
}

async function PrivatePost({ slug }: { slug: string }) {
  const token = (await cookies()).get('token')
  // Fetch and render private post using token
}

async function PublicPost({ slug }: { slug: string }) {
  // Fetch and render public post
}
```

If `PrivatePost` reads `cookies()` without its own `<Suspense>` boundary, an unlisted request to `/blog/private-draft` errors at runtime (a failure that build-time validation will miss if your `generateStaticParams` samples only cover public slugs). Keeping `await params` in `Page` and wrapping only `PrivatePost` lets Next.js cache the shell with the fallback while still reading each visitor's cookies on request.

## Trade-offs and when each pattern applies

- **First-hit latency vs. ISR caching (default mode):** Awaiting `params` outside `<Suspense>` alongside `generateStaticParams` means the first visitor to an unlisted path waits until rendering completes before receiving HTML, in exchange for cached ISR responses on subsequent hits.
- **Partial Prefetching changes the trade-off:** Enabling `partialPrefetching: true` in `next.config` lets Next.js stream the static heading and loading fallback immediately on the first direct visit to an unlisted path like `/blog/4`, while generating and caching the page in the background.
- **Keep `<Suspense>` around `params` when `generateStaticParams` is absent:** If a route has no static param samples, wrapping `params` access in `<Suspense>` (or `loading.tsx`) is mandatory so Next.js can emit a static shell and resolve `params` at request time.
- **Audit parent `loading.tsx` files:** Because `loading.tsx` creates an implicit `<Suspense>` boundary for child segments, a forgotten `loading.tsx` in a parent layout segment will silently disable unlisted-route ISR caching unless `partialPrefetching: true` is enabled.

## Sources

- [Next.js Dynamic Route Segments Documentation](https://nextjs.org/docs/app/api-reference/file-conventions/dynamic-routes)
