---
title: "نکته حرفه‌ای Next.js: خواندن‌های بدون کش در layout.js را با Suspense ایزوله کنید، چون loading.js زیر آن قرار دارد"
description: "از آنجا که layout.js دور loading.js پیچیده می‌شود، خواندن‌های بدون کش در layout باعث مسدود شدن ناوبری یا خطای بیلد در Cache Components می‌شوند، مگر اینکه در مرز Suspense اختصاصی خود ایزوله شوند."
date: 2026-12-14
cover: /images/blog/2026-12-14-nextjs-layout-loading-suspense.svg
tags: [next.js, pro-tip, performance]
draft: false
---

اضافه کردن یک فایل `loading.tsx` در کنار `layout.tsx` در ظاهر طوری به نظر می‌رسد که باید کل سگمنت مسیر را هنگام بارگذاری داده‌ها با یک اسکلتون پوشش دهد؛ اما این‌طور نیست. هرگونه خواندن بدون کش یا در زمان اجرا که مستقیماً داخل `layout.tsx` انجام شود، *بیرون* از `loading.tsx` اجرا می‌شود و باعث مسدود شدن انتقال ناوبری (navigation transition) یا شکست خوردن بیلد در حالت Cache Components می‌گردد.

## اشتباه رایج

یک سگمنت داشبورد معمولی معمولاً به کاربر واردشده یا کوکی تم در نوار ناوبری نیاز دارد، بنابراین layout در بالاترین سطح، پیش از رندر کردن `{children}`، تابع `cookies()` را می‌خواند یا یک `fetch` بدون کش اجرا می‌کند:

```tsx filename="app/dashboard/layout.tsx"
import { cookies } from 'next/headers'
import { getUser } from '@/app/lib/data'
import { UserName } from '@/app/ui/user-name'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const cookieStore = await cookies()
  const sessionId = cookieStore.get('session')?.value
  const user = await getUser(sessionId)

  return (
    <section>
      <nav>
        <UserName user={user.name} />
      </nav>
      <main>{children}</main>
    </section>
  )
}
```

حتی اگر فایل `app/dashboard/loading.tsx` دقیقاً در کنار این فایل وجود داشته باشد، ناوبری به `/dashboard` تا زمانی که `cookies()` و `getUser()` تکمیل شوند، آن رابط کاربری بارگذاری را نمایش نخواهد داد.

## چرا `loading.js` نمی‌تواند خواندن‌های layout را بگیرد

در سلسله‌مراتب کامپوننت‌های App Router که در [مرجع `layout.js` در مستندات Next.js](https://nextjs.org/docs/app/api-reference/file-conventions/layout) مستند شده است، `layout.js` بیرونی‌ترین کامپوننت یک سگمنت مسیر محسوب می‌شود. این فایل به ترتیب تودرتویی `template.js`، `error.js`، `loading.js`، `not-found.js` و `page.js` را در بر می‌گیرد. از آنجا که `loading.js` فقط زیردرخت پایین‌تر از layout — یعنی از `page.js` به بعد — را در بر می‌گیرد، نمی‌تواند یک fallback از نوع `Suspense` برای کارهای ناهمگام آغازشده در داخل خود `layout.js` فراهم کند.

نحوه دقیق رخ دادن خطا به این بستگی دارد که Cache Components فعال باشد یا خیر:

- **بدون Cache Components:** ناوبری در سمت کلاینت متوقف می‌ماند تا زمانی که `DashboardLayout` منتظر تکمیل `cookies()` و `getUser()` بماند. در طول این انتظار، fallback مربوط به `loading.js` هرگز ظاهر نمی‌شود.
- **با Cache Components:** در این حالت Next.js با `loading.js` به‌عنوان یک مرز `<Suspense>` معمولی برخورد می‌کند، نه یک نشانگر ویژه برای prefetch. هرگونه `fetch` بدون کش یا فراخوانی API زمان اجرا (`cookies()`، `headers()`) که مستقیماً داخل `layout.js` و بدون پوشش `<Suspense>` اختصاصی خود باشد، به‌جای مسدود کردن بی‌سروصدا در زمان اجرا، در زمان بیلد خطا ایجاد می‌کند.

در اینجا یک محدودیت معماری دوم نیز وجود دارد: layoutها نمی‌توانند propها را به `children` پاس دهند. واکشی یک رکورد کامل در `layout.tsx` به امید به اشتراک گذاشتن آن با `page.tsx` کار نمی‌کند؛ بنابراین کشاندن داده‌های اضافه در سطح صفحه به داخل layout، فقط سطح مسدودشدگی را گسترده‌تر می‌کند بدون آنکه کاری در لایه‌های پایین‌تر ذخیره شود.

## الگوی بهبودیافته

فایل `layout.tsx` را همگام (synchronous) و عاری از خواندن‌های بدون کش زمان اجرا نگه دارید و کارهای پویا را بسته به محل رندر شدنشان به یکی از دو مکان زیر منتقل کنید.

### ۱. پیچیدن UI پویای مختص layout در مرز `<Suspense>` اختصاصی

فراخوانی `cookies()` / `fetch` را از `DashboardLayout` خارج کرده و به یک Server Component اختصاصی (`DashboardNav`) ببرید و فقط همان کامپوننت را در `<Suspense>` بپیچید:

```tsx filename="app/dashboard/dashboard-nav.tsx"
import { cookies } from 'next/headers'
import { getUser } from '@/app/lib/data'
import { UserName } from '@/app/ui/user-name'

export async function DashboardNav() {
  const cookieStore = await cookies()
  const sessionId = cookieStore.get('session')?.value
  const user = await getUser(sessionId)

  return (
    <nav>
      <UserName user={user.name} />
    </nav>
  )
}
```

```tsx filename="app/dashboard/layout.tsx"
import { Suspense } from 'react'
import { NavSkeleton } from './nav-skeleton'
import { DashboardNav } from './dashboard-nav'

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <section>
      <Suspense fallback={<NavSkeleton />}>
        <DashboardNav />
      </Suspense>
      <main>{children}</main>
    </section>
  )
}
```

با این ساختار، پوسته ایستای layout بلافاصله استریم می‌شود، `NavSkeleton` جایگاه نوار ناوبری را تا زمان آماده شدن `DashboardNav` پر می‌کند و `loading.tsx` به‌صورت مستقل استریمینگ `page.tsx` را مدیریت می‌کند.

### ۲. انتقال درخواست‌های مشترک یا صفحه‌محور به `page.tsx`

اگر داده‌های بدون کش عمدتاً برای محتوای مسیر هستند — یا هم در ناوبری و هم در صفحه مورد نیازند — layout را برای آن‌ها مسدود نکنید. این داده‌ها را در `page.tsx` (که به‌طور خودکار توسط `loading.tsx` پوشش داده می‌شود) و در `DashboardNav` پیچیده‌شده با `<Suspense>` واکشی کنید و روی حذف درخواست‌های تکراری (request deduplication) تکیه کنید تا فراخوانی بالادستی در هر گذر رندر فقط یک بار اجرا شود.

فریم‌ورک Next.js درخواست‌های `fetch` یکسان را به‌صورت خودکار deduplicate می‌کند. برای کلاینت‌های پایگاه داده یا توابع کمکی ناهمگام سفارشی که از `fetch` استفاده نمی‌کنند، تابع را با [`cache`](https://react.dev/reference/react/cache) در React بپیچید:

```tsx filename="app/lib/data.ts"
import { cache } from 'react'

export const getUser = cache(async (id: string) => {
  const res = await fetch(`https://example.com/users/${id}`)
  return res.json()
})
```

هم `DashboardNav` و هم `app/dashboard/page.tsx` می‌توانند به‌طور مستقل `await getUser(id)` را فراخوانی کنند بدون آنکه واکشی دوگانه رخ دهد یا نیازی به ارسال prop از طریق `children` باشد.

## مصالحه‌ها و نکات مرتبط با layout

ایزوله کردن داده‌های layout در پس `<Suspense>` زمان دریافت اولین بایت (TTFB) و پاسخ‌گویی ناوبری را بهینه می‌کند، اما مصالحه‌هایی را به همراه دارد که باید به‌صورت صریح مدیریت شوند:

۱. **اندازه‌گذاری اسکلتون و تغییر چیدمان (layout shift):** از آنجا که `DashboardNav` پس از پوسته ایستا جایگزین می‌شود، `NavSkeleton` باید دقیقاً با ابعاد رندرشده نوار ناوبری هم‌خوانی داشته باشد تا از تغییر چیدمان تجمعی (cumulative layout shift) جلوگیری شود.
۲. **وضعیت کهنه در ناوبری به‌صورت طراحی‌شده:** به یاد داشته باشید که layoutها هنگام ناوبری بین صفحات هم‌سطح زیر یک layout مشترک دوباره رندر نمی‌شوند؛ Next.js آن‌ها را در سمت کلاینت کش می‌کند تا از کار تکراری سرور جلوگیری شود. به همین دلیل است که layoutها نمی‌توانند مستقیماً `searchParams` یا مسیر فعلی را بخوانند. اگر بخش‌های ثابتی از layout شما به مسیر فعال یا query string وابسته‌اند، به‌جای تلاش برای محاسبه آن روی سرور داخل `layout.tsx`، آن UI را به یک Client Component با استفاده از `usePathname` یا `useSearchParams` منتقل کنید.
۳. **چندین root layout باعث شکستن ناوبری نرم می‌شوند:** اگر پوسته‌های مجزا را با استفاده از چندین root layout (از طریق route groupها یا زیرشاخه‌ها بدون داشتن `app/layout.tsx` در سطح بالا) ایزوله کنید، ناوبری بین آن‌ها به‌جای انتقال سمت کلاینت باعث بارگذاری کامل صفحه می‌شود.

## چه زمانی مسدود کردن layout همچنان مناسب است

اگر Cache Components غیرفعال باشد و یک زیردرخت کامل واقعاً نتواند پیش از تکمیل یک بررسی زمان اجرا هیچ پوسته معناداری را نمایش دهد — برای مثال، مشخص کردن تم یک tenant یا اعمال دسترسی پیش از رندر چارچوب اطراف — اجازه دادن به `layout.tsx` برای `await` کردن همان یک بررسی، از چشمک زدن یک پوسته بدون استایل و جایگزینی ناگهانی بعدی جلوگیری می‌کند. حتی در این حالت نیز کارهای منتظرمانده را در حداقل نگه دارید و از تجمیع واکشی‌های سطح صفحه در layout خودداری کنید. به محض فعال کردن Cache Components، استفاده از مرزهای صریح `<Suspense>` در اطراف خواندن‌های زمان اجرا در داخل layoutها در هر صورت الزامی است.

## منابع

- [مرجع API فایل `layout.js` در Next.js](https://nextjs.org/docs/app/api-reference/file-conventions/layout)
- [مرجع `cache` در React](https://react.dev/reference/react/cache)
