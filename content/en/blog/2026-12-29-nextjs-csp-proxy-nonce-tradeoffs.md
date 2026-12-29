---
title: "Next.js Pro Tip: Implement Dynamic CSP Nonces via Proxy With Performance Trade-offs"
description: "Learn how to secure Next.js apps with request-time CSP nonces using Proxy, and understand the trade-offs regarding static rendering and CDN caching."
date: 2026-12-29
cover: /images/blog/2026-12-29-nextjs-csp-proxy-nonce-tradeoffs.svg
tags: [next.js, pro-tip, security, performance, routing]
draft: false
---

A robust Content Security Policy (CSP) is essential for defending a Next.js application against cross-site scripting (XSS), clickjacking, and unauthorized code injection. However, configuring strict CSP policies that rely on cryptographic nonces introduces critical architecture shifts. Because a nonce must be unique, unpredictable, and generated fresh on every single request, implementing a nonce-based CSP forces your application out of static rendering and disables default edge caching unless handled with extreme care.

### The Problem: Static Configuration vs. Request-Time Nonces

Many engineering teams attempt to define a nonce-based CSP statically inside `next.config.js` or through static headers. Because static pages are compiled at build time when no incoming request or response headers exist, a static approach cannot dynamically generate or inject unique per-request nonces. 

When you omit nonces and fall back to broad wildcards or `'unsafe-inline'`, you weaken your application security boundary, exposing scripts and styles to potential injection vulnerabilities. Conversely, attempting to run nonce-based setups without factoring in route-level rendering strategies breaks downstream static optimizations and introduces hidden request waterfalls.

### The Improved Pattern: Generating Nonces via Proxy

To implement a strict nonce-based CSP in Next.js, use a `proxy.ts` (or `proxy.js`) file to generate a cryptographic base64-encoded random string (`crypto.randomUUID()`) for every incoming request. This proxy injects the CSP header containing the nonce into both request headers (via an `x-nonce` header) and response headers, allowing Next.js to automatically attach the nonce to framework scripts, page-specific bundles, and inline elements.

```ts filename="proxy.ts"
import { NextRequest, NextResponse } from 'next/server'

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const isDev = process.env.NODE_ENV === 'development'
  const cspHeader = `
    default-src 'self';
    script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''};
    style-src 'self' 'nonce-${nonce}';
    img-src 'self' blob: data:;
    font-src 'self';
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-ancestors 'none';
    upgrade-insecure-requests;
`
  const contentSecurityPolicyHeaderValue = cspHeader
    .replace(/\s{2,}/g, ' ')
    .trim()

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set(
    'Content-Security-Policy',
    contentSecurityPolicyHeaderValue
  )

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  })
  response.headers.set(
    'Content-Security-Policy',
    contentSecurityPolicyHeaderValue
  )

  return response
}

export const config = {
  matcher: [
    {
      source: '/((?!api|_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
}
```

Once the proxy attaches the `x-nonce` header, Server Components can read the nonce using the `headers` utility function and pass it down to third-party script integrations like Google Tag Manager:

```tsx filename="app/page.tsx"
import { headers } from 'next/headers'
import Script from 'next/script'

export default async function Page() {
  const nonce = (await headers()).get('x-nonce')

  return (
    <Script
      src="https://www.googletagmanager.com/gtag/js"
      strategy="afterInteractive"
      nonce={nonce}
    />
  )
}
```

### Architectural Trade-offs and Operational Complexity

Adopting a nonce-based CSP via Proxy fundamentally alters how your application behaves in production:

1. **Forced Dynamic Rendering**: Because a fresh nonce is computed on every request, pages dependent on the CSP header must opt into dynamic rendering. You can explicitly enforce this behavior using the `connection()` utility from `next/server`.
2. **Loss of Static Optimization and ISR**: Static generation, Incremental Static Regeneration (ISR), and traditional CDN edge caching are disabled for pages requiring request-time nonces unless you configure advanced edge-worker header transformations.
3. **Partial Prerendering (PPR) Incompatibility**: PPR relies on static shells generated at build time. Because static shell scripts lack access to a request-time nonce, nonce-based CSP implementations are currently incompatible with PPR shells.
4. **Performance Impact**: Initial page load times may increase due to mandatory server-side rendering on every navigation, placing higher memory and CPU demands on your hosting infrastructure.

### When to Use Static CSP Without Nonces

If your application does not manage high-sensitivity data or face strict regulatory mandates requiring the elimination of `'unsafe-inline'`, a simpler static CSP defined directly in `next.config.js` avoids runtime overhead and preserves static caching tiers:

```js filename="next.config.js"
const isDev = process.env.NODE_ENV === 'development'

const cspHeader = `
    default-src 'self';
    script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''};
    style-src 'self' 'unsafe-inline';
    img-src 'self' blob: data:;
    font-src 'self';
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-ancestors 'none';
    upgrade-insecure-requests;
`

module.exports = {
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: cspHeader.replace(/\n/g, ''),
          },
        ],
      },
    ]
  },
}
```

Weigh your organization's threat model against hosting budgets: use strict nonces with dynamic rendering when security compliance is non-negotiable, and lean on static headers or experimental Subresource Integrity (SRI) features when maximizing edge cache hit rates is the primary operational goal.

## Sources
- [Next.js Content Security Policy Documentation](https://nextjs.org/docs/app/guides/content-security-policy)
