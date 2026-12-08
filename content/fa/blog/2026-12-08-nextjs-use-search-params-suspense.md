---
title: "نکته‌ی حرفه‌ای Next.js: useSearchParams را در کوچک‌ترین مرز Suspense بپیچید، وگرنه صفحه به رندر سمت کلاینت برمی‌گردد"
description: "در مسیر prerender‌شده‌ی Next.js، هوک useSearchParams همه‌چیز را تا نزدیک‌ترین مرز Suspense سمت کلاینت رندر می‌کند. مرز را محدود کنید یا رندر دینامیک را آگاهانه انتخاب کنید."
date: 2026-12-08
cover: /images/blog/2026-12-08-nextjs-use-search-params-suspense.svg
tags: [next.js, pro-tip, performance]
draft: false
---

`useSearchParams` شبیه خواندن بی‌خطر URL است، اما در مسیر prerender‌شده این‌طور نیست. سرور هنگام ساخت پوسته‌ی ایستا query string را نمی‌داند، پس این هوک تعیین می‌کند چه مقدار از صفحه به‌صورت HTML تحویل داده شود. یک جعبه‌ی جست‌وجو در بالای layout می‌تواند بی‌صدا صفحه‌ی ایستا را به صفحه‌ای تبدیل کند که تا لود شدن JavaScript خالی می‌ماند.

این موضوع را با [مرجع فعلی `useSearchParams`](https://nextjs.org/docs/app/api-reference/functions/use-search-params) که آخرین بار در ۲۰۲۶-۱۰-۱۹ به‌روز شده و [صفحه‌ی خطای missing Suspense](https://nextjs.org/docs/messages/missing-suspense-with-csr-bailout) بررسی کرده‌ام.

## الگوی مشکل‌دار

```tsx title="app/dashboard/page.tsx"
import { SearchBar } from "./search-bar";
import { ProjectList } from "./project-list";

export default function Page() {
    return (
        <>
            <SearchBar />
            <h1>Dashboard</h1>
            <ProjectList />
        </>
    );
}
```

```tsx title="app/dashboard/search-bar.tsx"
"use client";

import { useSearchParams } from "next/navigation";

export function SearchBar() {
    const search = useSearchParams().get("search");
    return <input defaultValue={search ?? ""} placeholder="Search projects" />;
}
```

اینجا دو چیز می‌تواند خراب شود و شکل هر دو متفاوت است.

**در production ممکن است build شکست بخورد.** مستندات می‌گویند صفحه‌ی ایستایی که `useSearchParams` را از یک Client Component صدا می‌زند باید داخل مرز `Suspense` باشد. در غیر این صورت `next build` با خطای «Missing Suspense boundary with useSearchParams» شکست می‌خورد.

**در توسعه متوجه نمی‌شوید.** مستندات یادآوری می‌کنند که در dev مسیرها بر حسب درخواست رندر می‌شوند، پس هوک suspend نمی‌کند و همه‌چیز بدون `Suspense` هم درست به نظر می‌رسد. اولین نشانه اغلب یک build قرمز در CI است.

## چرا این‌طور رفتار می‌کند

برای مسیر prerender‌شده، مستندات می‌گویند فراخوانی `useSearchParams` باعث می‌شود درخت Client Component *تا نزدیک‌ترین مرز `Suspense`* سمت کلاینت رندر شود. صفحه‌ی خطا هزینه را صریح می‌گوید: بدون مرز، کل صفحه به رندر سمت کلاینت می‌رود و ممکن است صفحه تا لود شدن JavaScript خالی بماند.

پس نزدیک‌ترین مرز تعیین می‌کند چه مقدار از صفحه را از دست می‌دهید. مرز دور یک input فقط همان input را هزینه می‌دهد؛ نبودن مرز یا مرزی خیلی بالا کل صفحه را. این مشکل هم درباره‌ی درستی است و هم Core Web Vitals، چون HTML ایستایی که باید عنصر LCP را حمل کند وجود ندارد.

## الگوی بهتر

هوک را در کوچک‌ترین Client Component جدا کنید و همان کامپوننت را بپیچید، نه صفحه را.

```tsx title="app/dashboard/search-bar.tsx"
"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

function Search() {
    const search = useSearchParams().get("search");
    return <input defaultValue={search ?? ""} placeholder="Search projects" />;
}

export function SearchBar() {
    return (
        <Suspense fallback={<input disabled placeholder="Search projects" />}>
            <Search />
        </Suspense>
    );
}
```

حالا عنوان و فهرست prerender می‌شوند و در HTML اولیه می‌رسند. fallback همان جای‌نگهدار رندر‌شده در سرور است و input واقعی وقتی مقدار هنگام hydration در دسترس شد جایش را می‌گیرد. مستندات دقیقاً همین شکل را توصیه می‌کنند: Client Componentهای بالای مرز می‌توانند prerender شوند و در HTML اولیه بیایند.

fallback را هم‌اندازه‌ی نتیجه‌ی نهایی بسازید. fallbackی با ارتفاع متفاوت هنگام جایگزینی به layout shift تبدیل می‌شود.

## سه جایگزین و زمان برتری هرکدام

### ۱. `searchParams` را در Page بخوانید

اگر صفحه Server Component است و داده به query بستگی دارد، مستندات پیشنهاد می‌کنند prop به نام `searchParams` را در Page بخوانید و مقدارها را با props به هر Server یا Client Component پایین بدهید. توجه کنید که این کار مسیر را دینامیک می‌کند، چون مقدار داده‌ی درخواست است.

```tsx title="app/dashboard/page.tsx"
export default async function Page({
    searchParams,
}: {
    searchParams: Promise<{ search?: string }>;
}) {
    const { search } = await searchParams;
    return <ProjectList search={search} />;
}
```

Layoutها فرق دارند: `searchParams` را دریافت نمی‌کنند، چون layout مشترک هنگام ناوبری دوباره رندر نمی‌شود و مقدار می‌تواند کهنه بماند. برای ویجت در سطح layout، `useSearchParams` در یک Client Component راه پشتیبانی‌شده است.

### ۲. promise را پایین بدهید و با `use()` باز کنید

Page از نوع Server Component می‌تواند promise مربوط به `searchParams` را به یک Client Component بدهد و آن با `use()` در React بازش کند. این کار suspend می‌کند، پس Client Component هنوز به مرز `Suspense` نیاز دارد. وقتی مقدار را بدون import کردن `next/navigation` می‌خواهید مناسب است، مثلاً در کامپوننتی که جاهای دیگر هم رندر می‌شود.

### ۳. مسیر را آگاهانه دینامیک کنید

اگر صفحه واقعاً به درخواست وابسته است، همین را صریح بگویید. مستندات پیشنهاد می‌کنند ابتدا در یک Server Component `await connection()` را صدا بزنید. این کار همه‌چیز زیر آن را از prerender خارج می‌کند و `useSearchParams` هنگام رندر اولیه‌ی سرور برای Client Component در دسترس است.

```tsx title="app/dashboard/page.tsx"
import { connection } from "next/server";
import { SearchBar } from "./search-bar";

export default async function Page() {
    await connection();
    return <SearchBar />;
}
```

مستندات می‌گویند `connection()` را به `export const dynamic = "force-dynamic"` قدیمی ترجیح دهید، چون رندر دینامیک را به درخواست ورودی گره می‌زند. هزینه را بدانید: پوسته‌ی ایستا را برای هرچه زیر این فراخوانی است از دست می‌دهید، پس این کار را پایین درخت انجام دهید.

## بده‌بستان‌ها و نکات احتیاطی

- **Cache Components قاعده را عوض می‌کنند.** با [Cache Components](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents)، طبق مستندات مرز فقط وقتی سمت کلاینت رندر می‌شود که بقیه‌ی مسیر prerender شده باشد. اگر هر کامپوننتی در مسیر داده‌ی درخواست مثل `cookies()` را بخواند، مرز هنگام درخواست در سرور و با search params واقعی رندر می‌شود. پس همان هوک می‌تواند بعد از تغییری به ظاهر نامرتبط در جای دیگر صفحه رفتار متفاوتی داشته باشد.
- **fallback همان چیزی است که خزنده‌ها و دستگاه‌های کند اول می‌بینند.** محتوای مهم برای SEO را داخل مرز فقط‌کلاینت نگذارید.
- **`console.log` برای مرز در سرور اجرا نمی‌شود.** در حالت prerender، مثال خود مستندات یادآوری می‌کند مقدار هنگام prerender لاگ نمی‌شود. به اثر جانبی سمت سرور تکیه نکنید.
- **اشکال‌زدایی.** وقتی خطای build نمی‌گوید کدام کامپوننت مقصر است، صفحه‌ی خطا دستور `next build --debug-prerender` را معرفی می‌کند که stack traceهای unminified با source map می‌دهد.
- **بررسی را خاموش نکنید.** گزینه‌ی `missingSuspenseWithCSRBailout` فقط در Next.js 14.x کار می‌کند و طبق مستندات حذف خواهد شد. در نسخه‌های فعلی ساختار را اصلاح کنید.

## وقتی الگوی اول مشکلی ندارد

اگر مسیر از قبل دینامیک است، چون بالاتر در یک Server Component `connection()` یا `cookies()` را await می‌کند، Client Component بدون Suspense که `useSearchParams` را به کار می‌برد با پارامترهای واقعی در سرور رندر می‌شود. برای ابزار داخلی کوچکی که هیچ‌وقت پوسته‌ی ایستا نمی‌خواهد، این انتخاب مشروعی است. فقط آن را یک انتخاب کنید، نه تصادف؛ چون اگر کسی بعداً مسیر را ایستا کند نتیجه build شکسته است و در توسعه هم قابل پیش‌بینی نیست.

## منابع

- [useSearchParams, Next.js docs](https://nextjs.org/docs/app/api-reference/functions/use-search-params)
- [Missing Suspense boundary with useSearchParams, Next.js docs](https://nextjs.org/docs/messages/missing-suspense-with-csr-bailout)
