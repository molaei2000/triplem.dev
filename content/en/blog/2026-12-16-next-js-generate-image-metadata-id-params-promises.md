---
title: "Next.js pro tip: generateImageMetadata receives id and params as promises in v16"
description: "Learn how Next.js v16 treats id and params as promises in generateImageMetadata and image rendering functions, and how to await them safely."
date: 2026-12-16
cover: /images/blog/2026-12-16-next-js-generate-image-metadata-id-params-promises.svg
tags: [next.js, pro-tip, performance, seo]
draft: false
---

When generating dynamic Open Graph images or custom icons in the Next.js App Router using `generateImageMetadata`, subtle runtime errors can creep in if you treat your parameters and generated IDs synchronously. Starting in Next.js version 16.0.0, both the `id` passed to the default image rendering function and the `params` object are asynchronous promises that must be awaited before use. 

Senior front-end engineers migrating codebases or writing new metadata files need to account for this change to prevent unhandled promise rejections or rendering failures during image generation.

### The Problem Pattern

In older versions of Next.js or when translating legacy code snippets, developers frequently access `params` or `id` directly as synchronous properties inside the default image component. 

```tsx filename="app/products/[id]/opengraph-image.tsx"
import { ImageResponse } from 'next/og'

export async function generateImageMetadata({ params }: { params: { id: string } }) {
  return [{ id: 'primary', size: { width: 1200, height: 600 }, alt: 'Product image' }]
}

// Problematic pattern in Next.js v16: accessing properties synchronously
export default function Image({ params, id }: { params: { id: string }; id: string }) {
  const productId = params.id // Error or undefined in v16
  const imageId = id           // Error or undefined in v16

  return new ImageResponse(
    <div style={{ fontSize: 48, background: '#000', color: '#fff' }}>
      Product {productId} - {imageId}
    </div>
  )
}
```

### Why It Fails

Next.js v16 evolved its internal request lifecycle and metadata architecture to optimize concurrent rendering and parallel data fetching. Because dynamic route parameters and generated object identifiers can be evaluated lazily or streamed alongside external data sources, `params` and `id` are now delivered as native JavaScript `Promise` instances. 

Attempting to read properties directly off these parameters without an `await` yields `undefined`, breaking runtime data lookups and causing your `ImageResponse` to fail or generate blank assets.

### The Improved Pattern

To ensure type safety and correct execution under Next.js v16, type both props as promises and explicitly await them at the top of your component block.

```tsx filename="app/products/[id]/opengraph-image.tsx"
import { ImageResponse } from 'next/og'
import { getCaptionForImage, getOGImages } from '@/app/utils/images'

export async function generateImageMetadata({ params }: { params: { id: string } }) {
  const images = await getOGImages(params.id)

  return images.map((image, idx) => ({
    id: idx,
    size: { width: 1200, height: 600 },
    alt: image.text,
    contentType: 'image/png',
  }))
}

export default async function Image({
  params,
  id,
}: {
  params: Promise<{ id: string }>
  id: Promise<number>
}) {
  // Await both promises introduced in Next.js v16.0.0
  const productId = (await params).id
  const imageId = await id
  const text = await getCaptionForImage(productId, imageId)

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#000',
        color: '#fafafa',
      }}
    >
      {text}
    </div>
  )
}
```

### Trade-Offs and Architectural Considerations

Awaiting `params` and `id` introduces asynchronous execution boundaries into your metadata file components. While this is necessary for concurrent rendering models, it means your image generation functions must perform sequential or parallel asynchronous operations (`await`) before returning the `ImageResponse` JSX tree. 

If your external data fetching layers (`getOGImages` or `getCaptionForImage`) suffer from latency, it can bottleneck asset compilation during builds or on-demand incremental static regeneration (ISR). Always leverage caching mechanisms or lightweight upstream calls when populating dynamic metadata images at scale.

## Sources

- [Next.js Documentation: generateImageMetadata](https://nextjs.org/docs/app/api-reference/functions/generate-image-metadata)
