---
title: "Next.js Pro Tip: Await draftMode() and Respect Caching Boundaries"
description: "Learn how to use the async draftMode() API in Next.js correctly, check isEnabled inside cached scopes, and avoid unintended cookie deletion bugs."
date: 2027-01-02
cover: /images/blog/2027-01-02-nextjs-draft-mode-async-await-caching-rules.svg
tags: [next.js, pro-tip, caching, performance, security]
draft: false
---

هنگام توسعه وب‌سایت‌های مبتنی بر محتوا یا بلاگ‌ها با Next.js، یکپارچه‌سازی ورک‌فلوهای پیش‌نمایش محتوا مستلزم استفاده از تابع `draftMode` از ماژول `next/headers` است. با این حال، استفاده نادرست از API ناهمگام (asynchronous) آن، عدم تطابق مرزهای کش (caching boundaries)، یا کوتاهی در تنظیم صحیح پیش‌بارگذاری لینک‌ها (link prefetching) می‌تواند باگ‌های ظریفی را ایجاد کند؛ از خطاهای مدیریت‌نشده Promise گرفته تا حذف تصادفی کوکی‌های جلسات فعال پیش‌نمایش.

### مسئله

از نسخه ۱۵ به بعد، تابع `draftMode` یک تابع ناهمگام است که یک Promise برمی‌گرداند. توسعه‌دهندگانی که از کدهای قدیمی‌تر مهاجرت می‌کنند یا پیاده‌سازی‌ها را با عجله انجام می‌دهند، اغلب فراموش می‌کنند که از `await` برای آن استفاده کنند و با `isEnabled` یا متدهای کمکی به شکل همگام (synchronous) رفتار می‌کنند.

علاوه بر این، فراخوانی متدهای تغییردهنده وضعیت مانند `enable()` یا `disable()` در محدوده دایرکتیوهای کش یا مسیریابی نادرست آن‌ها از طریق کامپوننت‌های استاندارد، جریان‌های اجرای مورد انتظار را مختل می‌کند.

این الگوی مشکل‌دار را در نظر بگیرید:

```tsx filename="app/page.tsx"
import { draftMode } from 'next/headers'

// MISTAKE: Treating draftMode as synchronous or querying un-awaited properties
export default async function Page() {
  const draft = draftMode() // Returns a Promise, not the draft object!
  
  return (
    <main>
      {/* Throws a runtime error or evaluates incorrectly */}
      <p>Draft Mode: {draft.isEnabled ? 'On' : 'Off'}</p>
    </main>
  )
}
```

علاوه بر این، اشاره دادن یک کامپوننت استاندارد `<Link>` به یک Route Handler که `draft.disable()` را بدون غیرفعال کردن prefetch فراخوانی می‌کند، باعث می‌شود Next.js در طول فرآیند prefetching، هندلر مسیر را اجرا کند—و این عملاً به جلسه پیش‌نمایش فعال کاربر پایان می‌دهد، صرفاً به این دلیل که کاربر موس خود را روی لینک نگه داشته یا آن را بارگذاری کرده است.

```tsx filename="app/components/ExitBanner.tsx"
import Link from 'next/link'

// MISTAKE: Pre-fetching the disable route handler prematurely deletes the cookie
export function ExitBanner() {
  return (
    <Link href="/api/disable-draft">
      Exit Draft Mode
    </Link>
  )
}
```

### رویکرد صحیح

برای مدیریت ایمن و کارآمد حالت پیش‌نمایش (draft mode) در اپلیکیشن‌های پروداکشن:

۱. **همیشه از `await` برای `draftMode()` استفاده کنید**: مطمئن شوید که از `async/await` یا تابع `use` در ری‌اکت برای حل کردن Promise بازگردانده شده توسط `draftMode()` بهره می‌گیرید.
۲. **قوانین کش را درک کنید**: مقدار بولین `isEnabled` را می‌توان با خیال راحت در محدوده‌های دایرکتیو کش (مانند توابعی که از `'use cache'` استفاده می‌کنند) بررسی کرد. با این حال، سایر پرایمتیوهای رانتایم مانند `cookies()` و `headers()` در آن محدوده‌ها ممنوع باقی می‌مانند و فراخوانی `enable()` یا `disable()` در محدوده کش، یک خطای صریح پرتاب می‌کند. وقتی حالت پیش‌نمایش فعال است، کامپوننت‌های تحت محدوده‌های کش برای تضمین محتوای تازه، به‌طور خودکار در هر درخواست دوباره اجرا می‌شوند.
۳. **محافظت از مسیرهای تغییردهنده وضعیت (Mutation Routes)**: هنگام فراخوانی Route Handlerهایی که `enable()` یا `disable()` را از طریق کامپوننت `<Link>` صدا می‌زنند، حتماً مقدار `prefetch={false}` را به آن پاس دهید.

```tsx filename="app/page.tsx"
import { draftMode } from 'next/headers'

export default async function Page() {
  // Correctly await the promise
  const { isEnabled } = await draftMode()

  return (
    <main>
      <h1>Enterprise Content Layout</h1>
      <p>Draft Mode is currently {isEnabled ? 'Enabled' : 'Disabled'}</p>
    </main>
  )
}
```

برای پاکسازی یا به‌روزرسانی وضعیت حالت پیش‌نمایش از طریق Route Handlerها:

```tsx filename="app/api/disable-draft/route.ts"
import { draftMode } from 'next/headers'

export async function GET(request: Request) {
  const draft = await draftMode()
  draft.disable()
  return new Response('Draft mode is disabled')
}
```

و هنگام لینک دادن به این هندلر از کامپوننت‌های UI خود:

```tsx filename="app/components/ExitBanner.tsx"
import Link from 'next/link'

export function ExitBanner() {
  return (
    {/* prefetch={false} prevents accidental session deletion on hover/viewport intersection */}
    <Link href="/api/disable-draft" prefetch={false}>
      Exit Draft Mode
    </Link>
  )
}
```

### مزایا، معایب و پیچیدگی‌های عملیاتی

- **انتشار مرزهای ناهمگام (Async Boundary Propagation)**: ناهمگام کردن `draftMode()` باعث می‌شود کامپوننت‌هایی که وضعیت‌های پیش‌نمایش را بررسی می‌کنند به عنوان Server Componentهای ناهمگام عمل کنند. این موضوع برای الگوهای مدرن App Router استاندارد است، اما اگر فچ کردن داده‌های بالادستی به وضعیت پیش‌نمایش وابسته باشد، نیازمند جانمایی دقیق مرزهای Suspense است.
- **هزینه‌های ابطال کش (Cache Invalidation Costs)**: وقتی حالت پیش‌نمایش فعال است، دور زدن دایرکتیوهای کش به این معناست که تمام توابع و کامپوننت‌های تحت آن محدوده در هر درخواست دوباره اجرا می‌شوند؛ این کار عملکرد سرور و زمان‌های پاسخ‌دهی را فدای به‌روزرسانی آنی محتوا در جریان‌های کاری ویراستاری می‌کند.
- **دور زدن امنیت کوکی**: Next.js هر بار که `next build` را اجرا می‌کنید، یک مقدار کوکی دورزننده جدید (`__prerender_bypass`) تولید می‌کند که از قابلیت پیش‌بینی یا حملات حدس توکن در دپلوی‌های مختلف پروداکشن جلوگیری می‌کند. اطمینان حاصل کنید که هنگام تست محلی روی پروتکل HTTP، مرورگر شما کوکی‌های شخص ثالث و دسترسی به محلی استوریج (local storage) را مجاز می‌داند.

## منابع
- [مرجع API تابع draftMode در Next.js](https://nextjs.org/docs/app/api-reference/functions/draft-mode)
