---
title: "Next.js Pro Tip: Serve Markdown to AI Agents via Accept Headers"
description: "Learn how to use Next.js rewrites and Route Handlers with Accept header matching to serve Markdown variants and HTML from the same URL."
date: 2026-12-27
cover: /images/blog/2026-12-27-nextjs-content-negotiation-rewrites-accept-header.svg
tags: [next.js, pro-tip, routing, caching]
draft: false
---

Modern web applications increasingly need to serve different representations of the same content based on the requesting client. For instance, a documentation site may need to deliver rich HTML interfaces to human users navigating via a browser, while simultaneously serving raw, clean Markdown to AI agents, LLM scrapers, or programmatic consumers targeting the exact same URL paths. 

Using separate URL structures like `/docs/slug` for humans and `/api/markdown/slug` for agents creates architectural friction, splits your SEO equity, and forces you to maintain dual routing logic. Next.js supports content negotiation out of the box by combining configuration-level rewrites with header matching and standard Route Handlers.

## The Problem

A common anti-pattern is building separate endpoints for alternative content formats or failing to account for cache partitioning when multiple response formats share a common path. If you return different content types from the exact same URL based on request headers without informing upstream CDNs or proxies, shared caches will inevitably serve a raw Markdown document to a web browser—or conversely, serve an HTML document to an AI agent expecting text structure.

Furthermore, developers often attempt complex negotiation inside UI components or Server Components, cluttering rendering logic with request header inspections that bypass static rendering optimization entirely.

## The Improved Pattern

To implement content negotiation cleanly in Next.js, leverage `next.config.js` rewrites with `has` filters matching the `Accept` header. This routes requests containing `text/markdown` to a dedicated Route Handler while leaving standard browser requests untouched.

First, configure your rewrites in `next.config.js` to intercept requests matching the target path pattern when the client's `Accept` header includes `text/markdown`:

```js [next.config.js]
module.exports = {
  async rewrites() {
    return [
      {
        source: '/docs/:slug*',
        destination: '/docs/md/:slug*',
        has: [
          {
            type: 'header',
            key: 'accept',
            value: '(.*)text/markdown(.*)',
          },
        ],
      },
    ]
  },
}
```

Next, implement the corresponding Route Handler to process the dynamic path parameter, fetch the underlying Markdown source, and return it with explicit content-type and cache-variation headers:

```ts [app/docs/md/[...slug]/route.ts]
import { getDocsMd, generateDocsStaticParams } from '@/lib/docs'

export async function generateStaticParams() {
  return generateDocsStaticParams()
}

export async function GET(_: Request, ctx: RouteContext<'/docs/md/[...slug]'>) {
  const { slug } = await ctx.params
  const mdDoc = await getDocsMd({ slug })

  if (mdDoc == null) {
    return new Response(null, { status: 404 })
  }

  return new Response(mdDoc, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      Vary: 'Accept',
    },
  })
}
```

## Trade-offs and Operational Caveats

While this pattern keeps your URLs unified and clean, you must consider several architectural trade-offs:

- **Cache Key Partitioning**: The inclusion of `Vary: Accept` is mandatory. It instructs downstream CDN nodes and browser caches that the response body varies depending on the incoming `Accept` header value. Without this header, shared caches will pollute responses between browsers and AI crawlers.
- **Static Prerendering**: By implementing `generateStaticParams` inside your Route Handler, Next.js can pre-render both HTML and Markdown variants at build time, ensuring optimal Time to First Byte (TTFB) without executing server logic on every request.
- **Direct Route Accessibility**: The destination path (`/docs/md/...`) remains directly accessible unless explicitly restricted. If you need to guarantee that Markdown payloads are exclusively served via header negotiation rather than direct URL navigation, you should intercept requests using Next.js `proxy` conventions to block unauthorized direct hits.

You can verify your configuration instantly from the terminal using `curl`:

```bash
# Requests Markdown representation
curl -H "Accept: text/markdown" https://example.com/docs/getting-started

# Requests standard HTML page
curl https://example.com/docs/getting-started
```

## Sources
- [Next.js Backend for Frontend Documentation](https://nextjs.org/docs/app/guides/backend-for-frontend)
