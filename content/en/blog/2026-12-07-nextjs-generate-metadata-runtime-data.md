---
title: "Next.js pro tip: reading cookies() in generateMetadata makes your whole page defer, so cache the metadata or mark it dynamic"
description: "With Cache Components on, generateMetadata follows the same rules as any component. Runtime data in it can fail the build; use 'use cache' or a dynamic marker."
date: 2026-12-07
cover: /images/blog/2026-12-07-nextjs-generate-metadata-runtime-data.svg
tags: [next.js, pro-tip, seo, caching]
draft: false
---

`generateMetadata` looks like a side function that sits next to the page. It isn't. Resolving it is part of rendering the page, and when the page uses Cache Components the same static-versus-dynamic rules apply to it as to any component. The result is a class of confusing build errors, and, where it doesn't error, metadata that arrives later than you expected.

I checked everything below against the current [`generateMetadata` reference](https://nextjs.org/docs/app/api-reference/functions/generate-metadata), last updated 2026-12-01.

## The problematic pattern

A page that is otherwise static, with metadata that reads a cookie:

```tsx title="app/products/[id]/page.tsx"
import { cookies } from "next/headers";

export async function generateMetadata({ params }: PageProps<"/products/[id]">) {
    const { id } = await params;
    const currency = (await cookies()).get("currency")?.value ?? "USD";
    const product = await getProduct(id);

    return { title: `${product.name} (${currency})` };
}

export default async function Page({ params }: PageProps<"/products/[id]">) {
    const { id } = await params;
    const product = await getProduct(id);
    return <ProductDetails product={product} />;
}
```

Per the docs, when Cache Components is enabled, metadata that touches runtime data (`cookies()`, `headers()`, `params`, `searchParams`) or does uncached data fetching defers to request time. What happens next depends on the rest of the page:

- If other parts of the page also defer, prerendering produces a static shell and the metadata streams in together with the other deferred content.
- If the page or layout is otherwise fully prerenderable, Next.js demands an explicit choice, and raises an error naming the page or layout that needs to be handled.

The docs call the second situation uncommon, which is why it errors: streaming metadata at runtime on a page that could have been fully static is almost always an accident. A cookie read added for a title suffix is exactly that kind of accident.

## Why it matters beyond the error

Even when it doesn't error, metadata resolution is on the render path. The docs describe [streaming metadata](https://nextjs.org/docs/app/api-reference/functions/generate-metadata#streaming-metadata): Next.js sends the initial UI without waiting for `generateMetadata`, and appends the resulting tags to `<body>` once it resolves. The docs say bots that execute JavaScript and inspect the full DOM, such as Googlebot, interpret this correctly.

HTML-limited bots, which can't run JavaScript (`facebookexternalhit` is the docs' example), get different treatment. Next.js detects them by User-Agent and holds the response until `generateMetadata` resolves, so the tags land in `<head>`. Slow metadata therefore costs TTFB for link-preview crawlers, and the people sharing your links see that as a missing or late preview.

So there are two failure modes: a build error you have to resolve, and a slow `generateMetadata` that the unfurlers wait on.

## The improved pattern

First question: does the metadata really need runtime data? A currency suffix in a `<title>` is not worth a dynamic page. If the metadata depends only on external data, mark it with `'use cache'`, as the docs show:

```tsx title="app/page.tsx"
export async function generateMetadata() {
    "use cache";
    const { title, description } = await db.query("site-metadata");
    return { title, description };
}
```

For a dynamic route, the same applies: pass what varies (here, the route param) and keep the cookie out.

```tsx title="app/products/[id]/page.tsx"
export async function generateMetadata({ params }: PageProps<"/products/[id]">) {
    "use cache";
    const { id } = await params;
    const product = await getProduct(id);
    return { title: product.name, description: product.summary };
}
```

Two details from the docs matter here. A cached `generateMetadata` must return serializable values, and `URL` instances aren't supported by Cache Functions, so a value like `metadataBase` should be returned as a string (`url.toString()`). And the cache directive doesn't remove the need to think about lifetime; if you use it, set it deliberately like you would anywhere else.

If the metadata genuinely needs runtime data, say so in the page with a dynamic marker. The docs' pattern is a component that renders nothing, wraps `await connection()` in a Suspense boundary with an empty fallback, and sits next to the static content:

```tsx title="app/page.tsx"
import { Suspense } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";

export async function generateMetadata() {
    const token = (await cookies()).get("token")?.value;
    // ... use token to fetch personalized metadata
    return { title: "Personalized Title" };
}

const Connection = async () => {
    await connection();
    return null;
};

async function DynamicMarker() {
    return (
        <Suspense fallback={null}>
            <Connection />
        </Suspense>
    );
}

export default function Page() {
    // Do not place `await connection()` here: it would keep the
    // <article> out of the static shell.
    return (
        <>
            <article>Static content</article>
            <DynamicMarker />
        </>
    );
}
```

The marker tells Next.js the dynamic content is intentional, and the empty fallback lets the static content prerender without adding loading UI.

## Deduplicating the data between metadata and page

The first snippet fetched the product twice, once in `generateMetadata` and once in the page. The docs state that `fetch` requests are automatically memoized for the same data across `generateMetadata`, `generateStaticParams`, layouts, pages and Server Components, and that React [`cache`](https://react.dev/reference/react/cache) can be used when `fetch` isn't available (an ORM or SDK call, for example). So if `getProduct` uses a database client, wrap it:

```ts title="lib/products.ts"
import { cache } from "react";

export const getProduct = cache(async (id: string) => {
    return db.product.findUnique({ where: { id } });
});
```

Then both callers share one query per request.

## Trade-offs and caveats

- **Personalised metadata is rarely worth it.** A title suffix derived from a cookie helps only the signed-in visitor's tab, and it costs you the static shell for that route.
- **A cached `generateMetadata` can't read runtime data.** Metadata that must vary per request has to take the marker route, or stop varying.
- **Don't switch off streaming casually.** `htmlLimitedBots: /.*/` disables streaming metadata, but the docs warn that overriding it can lengthen response times and that the default suits most cases. Reach for it only when you have measured a problem with how a specific client reads your tags.
- **The marker is an escape hatch, not a default.** It documents intent. If you add it everywhere, you've turned off the check that caught the accident.

The original pattern is still fine on a fully dynamic page, where metadata deferring to request time costs nothing extra because the page already does.

## Sources

- [Next.js docs: generateMetadata](https://nextjs.org/docs/app/api-reference/functions/generate-metadata)
