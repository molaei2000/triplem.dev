---
title: "نکته حرفه‌ای Next.js: محل await کردن params نسبت به Suspense، پیش‌رندر شدن layoutها و کش شدن مسیرهای فهرست‌نشده را تعیین می‌کند"
description: "در Cache Components در Next.js، این‌که params را داخل یا خارج از Suspense و loading.tsx await کنید، کنترل می‌کند که آیا layoutها پیش‌رندر شوند و مسیرهای فهرست‌نشده با ISR کش شوند یا خیر."
date: 2026-12-25
cover: /images/blog/2026-12-25-nextjs-params-suspense-cache-components.svg
tags: [next.js, pro-tip, caching, performance]
draft: false
---

نسخه ۱۶ Next.js دسترسی همگام (synchronous) به `params` را حذف کرد و `await params` (یا `use(params)` در React برای Client Components) را به یک گام مهاجرت مکانیکی در سراسر layoutها، pageها، route handlerها و `generateMetadata` تبدیل کرد. اما برخورد با این تغییر صرفاً به‌عنوان یک تغییر نحوی، دقیقاً همان جایی است که تیم‌ها هنگام فعال بودن Cache Components دچار مشکل می‌شوند.

بر اساس [مستندات Dynamic Route Segments در Next.js](https://nextjs.org/docs/app/api-reference/file-conventions/dynamic-routes)، دقیقاً همان خطی که در آن promise مربوط به `params` را نسبت به `<Suspense>` و `loading.tsx` باز (unwrap) می‌کنید، بسته به این‌که segment موردنظر `generateStaticParams` را export کرده باشد یا نه، رفتار را معکوس می‌کند:

- **بدون `generateStaticParams` (و در layoutها):** await کردن `params` در بالاترین سطح (top-level)، مانع از پیش‌رندر شدن (prerendering) می‌شود. باید پردازش `params` را به داخل یک مرز `<Suspense>` منتقل کنید.
- **با `generateStaticParams` (و در حالت غیرفعال بودن `partialPrefetching`):** قرار دادن `await params` داخل یک مرز `<Suspense>`—از جمله مرز ضمنی ناشی از وجود `loading.tsx` در همان segment یا یکی از والدهای آن—کش شدن ISR را برای مسیرهای فهرست‌نشده از کار می‌اندازد.

انجام برعکس این الگوها، یا باعث از بین رفتن پوسته استاتیک (static shell) در زمان build می‌شود یا مسیرهای فهرست‌نشده را در هر درخواست روی یک loading fallback مشترک قفل می‌کند.

## چرا جایگاه params در Cache Components اهمیت دارد

در App Router با Cache Components، `params` یک Promise است که وضعیت آن در زمان build به پیکربندی مسیر (route) بستگی دارد. وقتی `generateStaticParams` وجود نداشته باشد، Next.js در طول پیش‌رندر هیچ مقدار نمونه‌ای در اختیار ندارد، بنابراین `params` به‌عنوان داده زمان اجرا (runtime data) در نظر گرفته می‌شود. دسترسی به آن در خارج از `<Suspense>` باعث شکست تولید پوسته استاتیک می‌شود یا مانع پیش‌رندر شدن یک layout می‌گردد.

وقتی `generateStaticParams` وجود دارد، Next.js مسیرهای نمونه فهرست‌شده را در زمان build پیش‌رندر می‌کند و مسیرهای فهرست‌نشده را در زمان درخواست (on demand) رندر می‌نماید. با غیرفعال بودن `partialPrefetching`، کش کردن آن مسیرهای فهرست‌نشده از طریق ISR مستلزم آن است که Next.js پیش از ورود به یک مرز `<Suspense>`، مقدار `slug` را resolve کند.

## بدون generateStaticParams: params را به داخل Suspense منتقل کنید

یک اشتباه رایج در layoutهای مشترک یا صفحه‌های کاملاً پویا، await کردن `params` درست در ابتدای تابع کامپوننت است:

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

از آن‌جا که بدون `generateStaticParams`، `params` یک داده زمان اجرا محسوب می‌شود، await کردن آن در بالاترین سطح `BlogLayout` جلوی پیش‌رندر شدن پوسته layout توسط Next.js را می‌گیرد. در یک صفحه بدون `generateStaticParams` نیز همین `await` در بالاترین سطح، دسترسی زمان اجرا به پارامتر را بدون هیچ مرز fallback رها می‌کند.

در عوض، layout یا صفحه بیرونی را همگام (synchronous) نگه دارید، promiseِ awaitنشده `params` را از مرز یک `<Suspense>` عبور دهید و آن را درون کامپوننت فرزندِ داخل suspend باز کنید:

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

برای fallbackهای سطح صفحه بدون `generateStaticParams`، فایل `loading.tsx` به‌صورت خودکار مرز `<Suspense>` را ایجاد می‌کند. در layoutها، پاس دادن promise مربوط به `params` به یک فرزندِ پیچیده‌شده در `<Suspense>` باعث می‌شود پوسته layout پیرامونی در زمان build قابل پیش‌رندر باقی بماند.

در Client Components می‌توانید prop را مستقیماً با `use(params)` در React بخوانید یا در سطوح پایین‌تر درخت کلاینت، `useParams()` را صدا بزنید. ابزارهای کمکی TypeScript—یعنی `PageProps<'/route'>`، `LayoutProps<'/route'>` و `RouteContext<'/route'>`—مقادیر `params` را به‌صورت `string`، یا `string[]` برای segmentهای catch-all (`[...slug]`)، و یا `string[] | undefined` برای segmentهای optional catch-all (`[[...slug]]`) تایپ می‌کنند. وقتی تنها مجموعه ثابتی از مقادیر معتبر هستند (مانند `[locale]`)، نوع را در زمان اجرا با یک تابع assertion که `notFound()` را فراخوانی می‌کند، محدود (narrow) کنید.

## با generateStaticParams: await params را خارج از Suspense و loading.tsx نگه دارید

به محض اضافه کردن `generateStaticParams`، قانون جای‌گذاری برعکس می‌شود. اگر خواندن `params` را داخل `<Suspense>` بپیچید—یا یک فایل `loading.tsx` در segment فعلی یا هر یک از segmentهای والد باقی بگذارید—مسیرهای فهرست‌نشده دیگر به‌عنوان صفحات کامل کش نمی‌شوند:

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

حتی زمانی که `Content` یک تابع کمکی با `'use cache'` مانند `getPost(slug)` را صدا می‌زند، Next.js همچنان در هر بار بازدید از `/blog/4` رابط کاربری fallback مشترک را سرو می‌کند، زیرا خواندن `params` داخل یک مرز `<Suspense>` قرار گرفته است.

برای کش کردن مسیرهای فهرست‌نشده با ISR در زمانی که `partialPrefetching` خاموش است، `params` را مستقیماً در `Page` و خارج از تمام مرزهای `<Suspense>` await کنید (و مطمئن شوید هیچ `loading.tsx` آن segment یا والدهایش را در بر نگرفته است):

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

با قرار دادن `await params` خارج از `<Suspense>`، مسیرهای `/blog/1`، `/blog/2` و `/blog/3` در زمان build پیش‌رندر می‌شوند. نخستین درخواست برای `/blog/4` منتظر می‌ماند تا Next.js صفحه را رندر کند و درخواست‌های بعدی از صفحه کش‌شده استفاده می‌کنند.

## شاخه‌های وابسته به هر درخواست را ایزوله کنید، نه params را

مسیرهای واقعی اغلب اسلاگ‌های عمومی کش‌شده را با حالت‌های احراز هویت‌شده یا وابسته به کوکی ترکیب می‌کنند. await کردن `params` در بالای `Page` شما را مجبور نمی‌کند از `<Suspense>` برای شاخه‌های واقعاً پویا چشم‌پوشی کنید—فقط به این معناست که مرز باید دور آن شاخه قرار بگیرد، نه دور `params`:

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

اگر `PrivatePost` بدون داشتن مرز `<Suspense>` اختصاصی خود تابع `cookies()` را بخواند، یک درخواست فهرست‌نشده به `/blog/private-draft` در زمان اجرا خطا می‌دهد (خطایی که اگر نمونه‌های `generateStaticParams` شما فقط اسلاگ‌های عمومی را پوشش دهند، در اعتبارسنجی زمان build نادیده گرفته می‌شود). نگه داشتن `await params` در `Page` و پیچیدن فقط `PrivatePost` در `<Suspense>` به Next.js اجازه می‌دهد پوسته را به همراه fallback کش کند و در عین حال در هر درخواست کوکی‌های هر بازدیدکننده را بخواند.

## مصالحه‌ها و زمان کاربرد هر الگو

- **تأخیر نخستین بازدید در برابر کش شدن ISR (حالت پیش‌فرض):** await کردن `params` خارج از `<Suspense>` در کنار `generateStaticParams` به این معناست که نخستین بازدیدکننده یک مسیر فهرست‌نشده پیش از دریافت HTML تا پایان رندرینگ منتظر می‌ماند، و در عوض در بازدیدهای بعدی پاسخ‌های کش‌شده ISR را دریافت می‌کند.
- **Partial Prefetching این مصالحه را تغییر می‌دهد:** فعال کردن `partialPrefetching: true` در `next.config` به Next.js اجازه می‌دهد در نخستین بازدید مستقیم از یک مسیر فهرست‌نشده مانند `/blog/4`، بلافاصله تیتر استاتیک و loading fallback را استریم کند و هم‌زمان صفحه را در پس‌زمینه تولید و کش نماید.
- **در نبود `generateStaticParams`، `<Suspense>` را دور `params` نگه دارید:** اگر مسیری هیچ نمونه پارامتر استاتیکی ندارد، قرار دادن دسترسی به `params` داخل `<Suspense>` (یا `loading.tsx`) الزامی است تا Next.js بتواند یک پوسته استاتیک تولید کند و `params` را در زمان درخواست resolve نماید.
- **فایل‌های `loading.tsx` والد را بررسی کنید:** از آن‌جا که `loading.tsx` یک مرز ضمنی `<Suspense>` برای segmentهای فرزند ایجاد می‌کند، یک فایل `loading.tsx` فراموش‌شده در یک segment layout والد، به‌طور خاموش کش شدن ISR مسیرهای فهرست‌نشده را غیرفعال خواهد کرد، مگر این‌که `partialPrefetching: true` فعال شده باشد.

## منابع

- [مستندات Dynamic Route Segments در Next.js](https://nextjs.org/docs/app/api-reference/file-conventions/dynamic-routes)
