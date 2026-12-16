---
title: "Next.js pro tip: generateImageMetadata receives id and params as promises in v16"
description: "Learn how Next.js v16 treats id and params as promises in generateImageMetadata and image rendering functions, and how to await them safely."
date: 2026-12-16
cover: /images/blog/2026-12-16-next-js-generate-image-metadata-id-params-promises.svg
tags: [next.js, pro-tip, performance, seo]
draft: false
---

هنگام تولید تصاویر داینامیک Open Graph یا آیکون‌های سفارشی در App Router نکست.جی‌اس با استفاده از `generateImageMetadata`، اگر پارامترها و شناسه‌های تولید شده را به صورت همگام (Synchronous) مدیریت کنید، خطاهای زمان اجرای پنهانی ممکن است رخ دهند. از نسخه ۱۶.۰.۰ به بعد در Next.js، هم `id` ارسال شده به تابع رندر پیش‌فرض تصویر و هم آبجکت `params` به عنوان Promiseهای ناهمگام (Asynchronous) در نظر گرفته می‌شوند که باید قبل از استفاده، حتماً با `await` منتظر اتمام آن‌ها بمانید.

مهندسان ارشد فرانت‌اند که در حال مهاجرت کدهای موجود یا نوشتن فایل‌های متدادیتا جدید هستند، باید این تغییر را مد نظر قرار دهند تا از خطاهای اصطلاحاً unhandled promise rejection یا شکست در رندرینگ هنگام تولید تصویر جلوگیری کنند.

### الگوی مشکل‌ساز

در نسخه‌های قدیمی‌تر Next.js یا هنگام انتقال کدهای قدیمی (Legacy)، توسعه‌دهندگان مرتباً به `params` یا `id` مستقیماً به عنوان پراپرتی‌های همگام در داخل کامپوننت پیش‌فرض تصویر دسترسی پیدا می‌کنند.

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

### چرا این الگو دچار خطا می‌شود

نکست.جی‌اس نسخه ۱۶ چرخه حیات درخواست داخلی و معماری متدادیتا خود را تکامل بخشیده است تا رندر همزمان (Concurrent Rendering) و فچ کردن موازی داده‌ها را بهینه‌سازی کند. از آنجا که پارامترهای مسیر داینامیک و شناسه‌های آبجکت تولید شده می‌توانند به صورت تنبل (Lazy) ارزیابی شوند یا در کنار منابع داده خارجی به صورت استریم ارسال گردند، `params` و `id` اکنون به شکل نمونه‌های بومی `Promise` در جاوا اسکریپت تحویل داده می‌شوند.

تلاش برای خواندن مستقیم پراپرتی‌ها از روی این پارامترها بدون استفاده از کلمه کلیدی `await` مقدار `undefined` را برمی‌گرداند، که این امر جستجوی داده‌ها در زمان اجرا را مختل کرده و باعث شکست خوردن `ImageResponse` یا تولید دارایی‌های (Assets) خالی می‌شود.

### الگوی بهبود یافته

برای اطمینان از ایمنی نوع داده‌ها (Type Safety) و اجرای صحیح تحت نکست.جی‌اس نسخه ۱۶، هر دوپراپرتی را به عنوان Promise تایپ‌دهی کرده و صراحتاً در بالای بلوک کامپوننت خود منتظر آن‌ها بمانید.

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

### مباحث معماری و دادوستدها (Trade-Offs)

استفاده از `await` برای `params` و `id` مرزهای اجرای ناهمگام را وارد کامپوننت‌های فایل متدادیتا شما می‌کند. در حالی که این کار برای مدل‌های رندرینگ همزمان ضروری است، به این معناست که توابع تولید تصویر شما باید عملیات ناهمگام ترتیبی یا موازی (`await`) را پیش از بازگرداندن درخت JSX مربوط به `ImageResponse` انجام دهند.

اگر لایه‌های فچ کردن داده‌های خارجی شما (`getOGImages` یا `getCaptionForImage`) دچار تاخیر (Latency) شوند، این موضوع می‌تواند به گلوگاهی برای کامپایل دارایی‌ها در طول بیلد یا بازسازی افزایشی در لحظه (ISR) تبدیل شود. همیشه هنگام ساخت تصاویر متدادیتا داینامیک در مقیاس بزرگ، از مکانیزم‌های کشینگ (Caching) یا درخواست‌های سبک بالادستی بهره ببرید.

## منابع

- [Next.js Documentation: generateImageMetadata](https://nextjs.org/docs/app/api-reference/functions/generate-image-metadata)
