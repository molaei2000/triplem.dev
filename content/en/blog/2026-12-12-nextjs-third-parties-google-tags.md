---
title: "Next.js pro tip: load GTM or GA once with @next/third-parties, not both"
description: "Use @next/third-parties/google in Next.js to defer GTM or GA4 until after hydration, avoid duplicate tags and pageviews, and set nonces or server tagging."
date: 2026-12-12
cover: /images/blog/2026-12-12-nextjs-third-parties-google-tags.svg
tags: [next.js, pro-tip, performance]
draft: false
---

Third-party analytics and embed scripts routinely compete with application hydration when added directly to a document shell. Next.js provides `@next/third-parties/google` to defer Google Tag Manager and Google Analytics until after hydration occurs, and to lazy-load Google Maps embeds by default. Even with those wrappers in place, teams frequently ship redundant scripts, duplicate App Router pageviews, or lazy-loaded embeds above the fold.

Before adopting the package, note its release status in the [Next.js third-party libraries guide](https://nextjs.org/docs/app/guides/third-party-libraries): `@next/third-parties` is still marked **experimental** and under active development, and the documentation recommends installing `@next/third-parties@latest` alongside `next@latest`.

## The mistake: mounting both GTM and GA, or double-counting navigations

A common App Router setup mounts `<GoogleTagManager />` and `<GoogleAnalytics />` side by side in the root layout so marketing can manage tags in GTM while product engineers call `sendGAEvent` directly.

```tsx filename="app/layout.tsx"
import {
  GoogleAnalytics,
  GoogleTagManager,
} from '@next/third-parties/google'

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <GoogleTagManager gtmId="GTM-XYZ" />
      <body>{children}</body>
      <GoogleAnalytics gaId="G-XYZ" />
    </html>
  )
}
```

The [official guide](https://nextjs.org/docs/app/guides/third-party-libraries) explicitly warns against this split: if Google Tag Manager is already included in your application, configure Google Analytics inside GTM instead of rendering `<GoogleAnalytics />` as a separate component. Mounting both downloads and executes both `gtm.js` and `gtag.js` after hydration, splitting configuration across two containers and multiplying third-party main-thread work.

A second frequent mistake happens during client-side route transitions. `GoogleAnalytics` relies on Google Analytics 4's Enhanced Measurement ("Page changes based on browser history events") to record pageviews automatically when the browser history state changes across Next.js navigations. If you also wire up manual pageview calls via `sendGAEvent`, every soft navigation gets recorded twice unless you disable the default pageview measurement in your GA Admin settings.

Finally, `sendGTMEvent` and `sendGAEvent` both push into `dataLayer`. Calling either helper inside a Client Component without mounting the matching `<GoogleTagManager />` or `<GoogleAnalytics />` component in a parent layout, page, component, or the same file leaves the container uninitialized.

## The pattern: one root container, Client Component event helpers

Keep a single Google container in your Server Component root layout—either `<GoogleTagManager />` when GTM owns your tags, or `<GoogleAnalytics />` when you only need GA4. Place event triggers in small `'use client'` leaf components.

```tsx filename="app/layout.tsx"
import { GoogleTagManager } from '@next/third-parties/google'

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <GoogleTagManager gtmId="GTM-XYZ" />
      <body>{children}</body>
    </html>
  )
}
```

With the container mounted in `app/layout.tsx`, any Client Component in the tree can dispatch events into `dataLayer` using `sendGTMEvent`:

```tsx filename="app/components/event-button.tsx"
'use client'

import { sendGTMEvent } from '@next/third-parties/google'

export function EventButton() {
  return (
    <button
      onClick={() => sendGTMEvent({ event: 'buttonClicked', value: 'xyz' })}
    >
      Send Event
    </button>
  )
}
```

If your application does not use GTM, swap in `<GoogleAnalytics />` in the root layout and use `sendGAEvent('event', 'buttonClicked', { value: 'xyz' })` from Client Components instead. For sites that only need tracking on a specific route rather than globally, both `<GoogleTagManager />` and `<GoogleAnalytics />` can be rendered inside a single `app/page.js` (or `pages/index.js` and `pages/_app.js` in the Pages Router) rather than the root layout.

## Production options: server-side tagging, CSP nonces, and embeds

Both tag components expose props tailored for production constraints without dropping down to raw `<script>` tags:

- **Server-side tagging and tag gateways (`GoogleTagManager`)**: Pass `gtmScriptUrl` to serve `gtm.js` from your own tagging server instead of the default `https://www.googletagmanager.com/gtm.js`. When using Google tag gateway for advertisers with `gtmScriptUrl`, `gtmId` can be omitted. Environment previews are supported via `auth` (`gtm_auth`) and `preview` (`gtm_preview`), and you can customize the container's initial object or global name with `dataLayer` and `dataLayerName`.
- **Strict CSP and debugging (`GoogleAnalytics`)**: Pass a `nonce` prop to align `gtag.js` injection with your Content Security Policy, set `debugMode` when verifying events, or override `dataLayerName` if `dataLayer` collides with another integration.

When embedding maps with `GoogleMapsEmbed`, pay attention to viewport placement:

```tsx filename="app/page.tsx"
import { GoogleMapsEmbed } from '@next/third-parties/google'

export default function Page() {
  return (
    <GoogleMapsEmbed
      apiKey="XYZ"
      height={200}
      width="100%"
      mode="place"
      q="Brooklyn+Bridge,New+York,NY"
      loading="eager"
    />
  )
}
```

By default, `GoogleMapsEmbed` sets the iframe's `loading` attribute to lazy because embeds usually sit below the fold. If a map renders immediately in the initial viewport, override `loading` explicitly so the browser does not delay an above-the-fold frame.

## Trade-offs and when the alternative still fits

Deferring scripts until after hydration protects initial rendering and interactivity, which is the main reason to use `@next/third-parties/google` over inline head scripts. That ordering carries two practical trade-offs:

1. **Pre-hydration window**: Because the underlying GTM or GA scripts are fetched after hydration occurs, tags do not run before hydration completes. If your tracking relies on capturing events immediately during the pre-hydration gap or requires synchronous head execution, verify how your `dataLayer` queue behaves under slow network conditions.
2. **Experimental package churn**: Because `@next/third-parties` is still experimental and tracks `@latest` alongside `next@latest`, treat upgrades with the same CI scrutiny you apply to canary features rather than assuming stable SemVer guarantees.

The alternative patterns still have clear uses. Render `<GoogleAnalytics />` directly when you have no need for GTM's container overhead. Send manual pageview events via `sendGAEvent` only when you intentionally turn off GA4's automatic browser-history pageview tracking in Enhanced Measurement—for example, when you need custom pageview filtering across dynamic App Router routes without double-counting transitions.

## Sources

- [Next.js Docs: How to optimize third-party libraries](https://nextjs.org/docs/app/guides/third-party-libraries)
