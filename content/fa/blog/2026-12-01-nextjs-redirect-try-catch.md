---
title: "نکته‌ی Next.js: redirect() و notFound() خطا پرتاب می‌کنند، پس try/catch ناوبری را می‌بلعد"
description: "redirect() و notFound() با پرتاب خطا کار می‌کنند. اگر داخل try/catch باشند، catch ناوبری را می‌بلعد. فراخوانی را بیرون از try ببرید یا دوباره پرتاب کنید."
date: 2026-12-01
cover: /images/blog/2026-12-01-nextjs-redirect-try-catch.svg
tags: [next.js, pro-tip, error-handling]
draft: false
---

گذاشتن `try/catch` دفاعی دور یک واکشی داده کاملاً عادی است. اما `notFound()` یا `redirect()` داخل همان `try` باگ است. هر دو تابع رندر را با پرتاب یک خطای داخلی تمام می‌کنند، و بلوک catch ای که فقط لاگ می‌گیرد و ادامه می‌دهد، 404 یا ریدایرکت شما را به صفحه‌ای عادی تبدیل می‌کند که انگار هیچ اتفاقی نیفتاده رندر می‌شود. چیزی با صدای بلند شکست نمی‌خورد، برای همین این باگ راحت از code review رد می‌شود.

این نکته رفتار را با مستندات فعلی تطبیق می‌دهد: [`redirect`](https://nextjs.org/docs/app/api-reference/functions/redirect) (آخرین به‌روزرسانی ۲۰۲۶-۰۷-۲۸) و [`unstable_rethrow`](https://nextjs.org/docs/app/api-reference/functions/unstable_rethrow) (آخرین به‌روزرسانی ۲۰۲۶-۰۳-۰۳).

## الگوی مشکل‌دار

```tsx title="app/post/[id]/page.tsx"
import { notFound } from "next/navigation";

export default async function Page({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    let post;

    try {
        post = await fetch(`https://api.example.com/posts/${id}`).then((res) => {
            if (res.status === 404) notFound(); // throws...
            if (!res.ok) throw new Error(res.statusText);
            return res.json();
        });
    } catch (err) {
        console.error(err); // ...and lands here
    }

    return <h1>{post?.title}</h1>; // renders with post === undefined
}
```

مستندات `unstable_rethrow` تقریباً همین شکل را برای نشان دادن مشکل می‌آورند: خطایی که `notFound()` پرتاب می‌کند در `try/catch` گرفته می‌شود و `not-found.js` هرگز رندر نمی‌شود. مستندات `redirect` هم درباره‌ی تابع خودش همین را می‌گوید: خطا پرتاب می‌کند، پس آن را بیرون از بلوک `try` صدا بزنید.

بدی ماجرا در بی‌صدا بودن شکست است. یک صفحه‌ی عادی با کد `200` و داده‌ی خالی می‌گیرید، یک `console.error` که شبیه خطای واکشی است، و ریدایرکتی که هرگز انجام نمی‌شود.

## راه‌حل اول: فراخوانی را بیرون از try ببرید

راهنمای خود مستندات این است که تابع پرتاب‌کننده بیرون از `try` بماند. ساده‌ترین راه این است که `try` فقط کاری را انجام دهد که واقعاً ممکن است شکست بخورد و بعد از آن شاخه‌بندی کنید:

```tsx title="app/post/[id]/page.tsx"
import { notFound, redirect } from "next/navigation";

async function loadPost(id: string) {
    try {
        const res = await fetch(`https://api.example.com/posts/${id}`);
        if (res.status === 404) return { kind: "missing" as const };
        if (!res.ok) return { kind: "error" as const };
        return { kind: "ok" as const, post: await res.json() };
    } catch (err) {
        console.error(err);
        return { kind: "error" as const };
    }
}

export default async function Page({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    const result = await loadPost(id);

    if (result.kind === "missing") notFound();
    if (result.kind === "error") redirect("/posts");

    return <h1>{result.post.title}</h1>;
}
```

تابع داده به‌جای پرتاب خطاهای فریم‌ورک یک union تفکیک‌شده برمی‌گرداند، و کامپوننت که `try` ندارد تصمیم می‌گیرد چه شود. این با نکته‌ی دیگری در مستندات `unstable_rethrow` هم‌خوان است: اگر فراخوانی‌های پرتاب‌کننده را کپسوله کنید و **فراخواننده** استثنا را مدیریت کند، شاید اصلاً به آن نیازی نداشته باشید. TypeScript هم کمک می‌کند، چون `redirect` با نوع `never` تعریف شده، پس نیازی به `return redirect()` نیست و narrowing جریان کنترل بعد از آن کار می‌کند.

## راه‌حل دوم: وقتی نمی‌توانید ساختار را عوض کنید، دوباره پرتاب کنید

گاهی `try` یک بلوک بزرگ را می‌پوشاند، یا یک callback کتابخانه به‌جای شما `notFound()` را صدا می‌زند. مستندات برای این حالت `unstable_rethrow` را می‌دهند:

```tsx
import { notFound, unstable_rethrow } from "next/navigation";

try {
    await doWork(); // may call notFound(), redirect(), or fail for real
} catch (err) {
    unstable_rethrow(err);
    console.error(err);
}
```

مستندات می‌گویند آن را در ابتدای بلوک catch صدا بزنید و خطا را تنها آرگومان بدهید، و داخل handler ی `.catch` یک promise هم کار می‌کند. خطاهای داخلی Next.js را دوباره پرتاب می‌کند و بقیه را به کد مدیریت شما می‌سپارد.

دو نکته مهم است:

- فهرست خطاهای داخلی از `notFound()` و `redirect()` گسترده‌تر است و `permanentRedirect()` را هم شامل می‌شود. اگر یک route segment طوری تنظیم شده باشد که مگر وقتی استاتیک است خطا بدهد، APIهای زمان درخواست مثل `cookies`، `headers`، `searchParams` و `fetch` بدون کش هم خطا پرتاب می‌کنند، و مستندات می‌گوید آن‌ها را هم نباید گرفت. مستندات همچنین یادآوری می‌کند که Partial Prerendering این رفتار را تغییر می‌دهد.
- پاک‌سازی منابع باید پیش از فراخوانی `unstable_rethrow` یا در بلوک `finally` انجام شود، چون دوباره پرتاب کردن بلوک catch را تمام می‌کند.

## بده‌بستان‌ها و نکات احتیاطی

- **ناپایدار علامت‌گذاری شده است.** مستندات نشان «Unstable» دارند و می‌گویند API ممکن است تغییر کند و برای production توصیه نمی‌شود. به همین دلیل بازسازی ساختار (راه‌حل اول) پیش‌فرض بهتری است و `unstable_rethrow` راه فرار برای کدی است که نمی‌توانید تغییرش دهید.
- **فقط وقتی هر دو نوع خطا ممکن است برسند.** مستندات فقط وقتی توصیه‌اش می‌کنند که استثناهای گرفته‌شده هم خطای برنامه و هم استثنای کنترل‌شده‌ی فریم‌ورک را شامل شوند. اگر `try` فقط کدی را می‌پوشاند که نمی‌تواند این توابع را صدا بزند، به آن نیازی نیست.
- **معنای redirect به بستر بستگی دارد.** در بستر streaming، `redirect` یک meta tag می‌گذارد تا ریدایرکت سمت کلاینت انجام شود. در Server Action وقتی JavaScript در دسترس است ناوبری سمت کلاینت انجام می‌دهد، برای ارسال فرم با progressive enhancement پاسخ 303 می‌دهد، و در غیر این صورت 307. فرض نکنید همه‌جا ریدایرکت HTTP سخت است.
- **event handlerهای کلاینت متفاوت‌اند.** `redirect` را می‌شود حین رندر در Client Component صدا زد، اما داخل event handler نه. آنجا از `useRouter` استفاده کنید.
- **ریدایرکت پیش از رندر** طبق همان صفحه بهتر است در `next.config.js` یا Proxy انجام شود، اگر تصمیم به داده‌ی رندرشده وابسته نیست.

## یک ممیزی سریع

در کدبیس دنبال `notFound(` و `redirect(` بگردید و scope اطراف هر مورد را ببینید. هر چیزی داخل `try` ای که `catch` دارد مشکوک است، و همین‌طور هر چیزی داخل callback ای که به یک helper خطاگیر مثل `safe()` یا `withRetry()` داده شده. Server Actionها هم همین بررسی را لازم دارند، چون مستندات آنجا هم صدا زدن `redirect` بیرون از `try` را می‌گوید.

الگویی که روش اولیه در آن درست است: `try/catch` ای که فقط `fetch` و `res.json()` را می‌پوشاند و `notFound()` و `redirect()` بعد از آن آمده‌اند. هیچ چیز داخل آن `try` خطای فریم‌ورک پرتاب نمی‌کند، پس چیزی برای دوباره پرتاب کردن نیست.

## منابع

- https://nextjs.org/docs/app/api-reference/functions/redirect
- https://nextjs.org/docs/app/api-reference/functions/unstable_rethrow
- https://nextjs.org/blog
