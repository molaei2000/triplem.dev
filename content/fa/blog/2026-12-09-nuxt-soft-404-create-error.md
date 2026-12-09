---
title: "نکته‌ی Nuxt: بعد از useFetch از createError استفاده کنید، وگرنه رکورد ناموجود مثل یک صفحه‌ی عادی رندر می‌شود"
description: "وقتی useFetch مقدار null برمی‌گرداند، Nuxt خودش پاسخ 404 نمی‌دهد. بعد از fetch از createError استفاده کنید، به fatal و ssrErrorBoundary دقت کنید و وضعیت پاسخ را بررسی کنید."
date: 2026-12-09
cover: /images/blog/2026-12-09-nuxt-soft-404-create-error.svg
tags: [nuxt, pro-tip, error-handling, seo]
draft: false
---

در ۷۲ ساعت گذشته چیز پایدار و مهمی منتشر نشد. [صفحه‌ی انتشارهای Vue](https://github.com/vuejs/core/releases) یک release candidate از 3.6.0 و یک پچ از 3.5 را نشان می‌دهد، [صفحه‌ی انتشارهای Vite](https://github.com/vitejs/vite/releases) پچ‌هایی بعد از 8.4.0 دارد و [مطلب امنیتی دسامبر Node.js](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases) هنوز فقط پیش‌اعلان است، بدون جزئیات CVE یا نسخه‌های اصلاح‌شده. پس امروز یک نکته‌ی Nuxt درباره‌ی خطایی می‌نویسم که ارسالش آسان و دیدنش سخت است: soft 404.

## اشتباه رایج

یک صفحه‌ی داینامیک رکوردی را از API می‌خواهد. API پاسخ می‌دهد، اما رکورد وجود ندارد و `data` برابر `null` است. قالب صفحه با `v-if` جلوی این حالت را می‌گیرد و بازدیدکننده یک حالت خالی می‌بیند.

```vue
<!-- pages/movies/[slug].vue -->
<script setup lang="ts">
const route = useRoute();
const { data: movie } = await useFetch(`/api/movies/${route.params.slug}`);
</script>

<template>
    <article v-if="movie">
        <h1>{{ movie.title }}</h1>
    </article>
    <p v-else>Movie not found.</p>
</template>
```

هیچ‌چیز در این کد به Nuxt نمی‌گوید که درخواست شکست خورده است. صفحه مثل یک صفحه‌ی عادی رندر می‌شود، با وضعیت پاسخ یک صفحه‌ی عادی، یک `<title>` معمولی و تگ‌های canonical و داده‌ی ساخت‌یافته‌ای که از حالت جایگزین شما می‌آید. خزنده سندی می‌بیند که شبیه محتواست. با گذشت زمان، هر URL غلط یا حذف‌شده به صفحه‌ی قابل‌ایندکسی تبدیل می‌شود که در پاسخ 200 می‌گوید «پیدا نشد».

## چرا این اتفاق می‌افتد

`useFetch` و `useAsyncData` خطا پرتاب نمی‌کنند. طبق [مستندات مدیریت خطا](https://nuxt.com/docs/4.x/getting-started/error-handling)، شکست‌ها در `error` برگردانده می‌شوند و پرتاب نمی‌شوند؛ به همین دلیل `<NuxtErrorBoundary>` هم آن‌ها را نمی‌گیرد. نتیجه‌ی خالی هم اصلاً شکست نیست: API می‌تواند قانونی با `200` و `null` جواب بدهد، یا handler شما `404` برگرداند که در `error.value` می‌نشیند. در هر دو حالت تابع setup ادامه می‌دهد، مگر اینکه خودتان متوقفش کنید.

رندر و وضعیت دو تصمیم جداگانه‌اند. قالب تصمیم می‌گیرد چه چیزی کشیده شود؛ فقط خطایی که از مسیر مدیریت خطای Nuxt بالا برود تعیین می‌کند که پاسخ یک پاسخ خطاست.

## راه‌حل: بعد از fetch پرتاب کنید

الگوی [مستندات مدیریت خطا](https://nuxt.com/docs/4.x/getting-started/error-handling) این است که نتیجه را در `setup` بررسی کنید و `createError` پرتاب کنید:

```vue
<script setup lang="ts">
const route = useRoute();
const { data: movie } = await useFetch(`/api/movies/${route.params.slug}`);

if (!movie.value) {
    throw createError({
        status: 404,
        statusText: "Page Not Found",
    });
}
</script>
```

روی سرور، `createError` پرتاب‌شده صفحه‌ی خطای تمام‌صفحه را فعال می‌کند؛ اگر `error.vue` داشته باشید همان رندر می‌شود و روی کلاینت با `clearError` می‌توان آن را پاک کرد. `statusText` باید کوتاه و سازگار با HTTP باشد؛ توضیح بلندتر را در `message` بگذارید. [مرجع `createError`](https://nuxt.com/docs/4.x/api/utils/create-error) فیلدهای `status`، `statusText`، `message`، `data`، `cause`، `fatal`، `name` و `stack` را می‌پذیرد و می‌گوید رشته‌ی ساده به `message` تبدیل می‌شود و `status` پیش‌فرض 500 است.

دو نکته:

- بررسی باید بعد از `await` اجرا شود. پرتاب پیش از رسیدن داده چیزی را آزمایش نمی‌کند.
- اگر خود API خطا داده باشد، در `error.value` می‌نشیند و `movie.value` خالی است، پس همان شرط آن را هم پوشش می‌دهد. خطای اصلی را به‌عنوان `cause` بدهید:

```ts
const { data: movie, error } = await useFetch(`/api/movies/${route.params.slug}`);

if (!movie.value) {
    throw createError({
        status: 404,
        statusText: "Page Not Found",
        cause: error.value ?? undefined,
    });
}
```

`cause` در توسعه نگه داشته و روی صفحه‌ی خطا نشان داده می‌شود و طبق مستندات، در محصول (production) هرگز وارد پاسخ خطا یا payload صفحه‌ی خطا نمی‌شود. پس جای امنی برای زمینه‌ی دیباگ است. ورودی پویای کاربر را در `message` نگذارید؛ مستندات آن را برای مسیرهای API یک ریسک امنیتی می‌داند.

## fatal، ناوبری کلاینت و صفحه‌ی خطا

روی سرور، پرتاب همیشه به صفحه‌ی خطا می‌رسد. روی کلاینت فرق می‌کند: `createError` پرتاب‌شده به‌صورت پیش‌فرض non-fatal است و انتظار می‌رود خودتان مدیریتش کنید. با `fatal: true` صفحه‌ی خطای تمام‌صفحه اجباری می‌شود. برای ناوبری کلاینتی به یک رکورد ناموجود تصمیم بگیرید کدام را می‌خواهید:

```ts
throw createError({ status: 404, statusText: "Not Found", fatal: true });
```

اگر در ناوبری کلاینتی `fatal` را نگذارید، بازدیدکننده می‌تواند در صفحه‌ی قبلی بماند و خطا با کد خودتان مدیریت شود؛ این گاهی برای یک عمل شکست‌خورده‌ی درون‌برنامه‌ای UX بهتری است، اما برای یک صفحه‌ی ناموجود به‌ندرت.

پاک کردن خطا صریح است. `clearError({ redirect: "/" })` آن را پاک می‌کند و در صورت نیاز به یک مسیر امن می‌رود. مستندات یک هشدار دارد: اگر پلاگینی خطا پرتاب کرده باشد، تا پاک شدن خطا دوباره اجرا نمی‌شود؛ پس پیش از تکیه بر مقادیر پلاگین در `error.vue` آن‌ها را بررسی کنید.

## هشدار: ssrErrorBoundary وضعیت را عوض می‌کند

اگر `<NuxtErrorBoundary>` را دور بخشی از صفحه می‌گذارید که fetch می‌کند، یادتان باشد [مستندات مدیریت خطا](https://nuxt.com/docs/4.x/getting-started/error-handling) `experimental.ssrErrorBoundary` را چطور توصیف می‌کند. وقتی فعال باشد، که با `compatibilityVersion` برابر `5` پیش‌فرض است، اسلات `#error` با وضعیت `200` در پاسخ HTML رندر می‌شود و کلاینت در همان حالت هیدریت می‌شود. این ابزار درستی برای ویجتی است که ممکن است خراب شود و ابزار اشتباهی برای منبع اصلی صفحه. boundary همچنین فراخوانی‌های `showError`، خطاهای میدل‌ور مسیر یا ناوبری و شکست‌های `useFetch` و `useAsyncData` را نمی‌گیرد.

پس تقسیم کار این است:

| وضعیت                                    | ابزار                                                  |
| ---------------------------------------- | ------------------------------------------------------ |
| رکورد خود صفحه وجود ندارد                | `throw createError` در `setup`، بیرون از هر boundary   |
| یک ویجت فرعی خراب می‌شود                 | `<NuxtErrorBoundary>` با اسلات `#error`                |
| هدایت از منبع حذف‌شده                    | `navigateTo` در میدل‌ور، نه خطا                        |

## بدهبستان‌ها

- پرتاب کل صفحه را با صفحه‌ی خطا جایگزین می‌کند. اگر می‌خواهید layout بماند و فقط محتوا عوض شود، آن را در `error.vue` مدیریت کنید، نه با boundary دور fetch.
- حالا هر صفحه‌ی داینامیک به این شرط نیاز دارد. اگر زیاد دارید، یک composable کوچک بنویسید که `useFetch` را بپیچد و پرتاب کند، به‌جای تکرار بررسی.
- مستندات نمی‌گویند خود صفحه‌ی خطای تمام‌صفحه چه وضعیت HTTP برمی‌گرداند، پس فرضش نکنید. روی استقرار خودتان بررسی کنید.

## بررسی کنید

به مرورگر اعتماد نکنید؛ پاسخ را ببینید:

```bash
curl -I http://localhost:3000/movies/does-not-exist
```

خط وضعیت یک URL ناموجود و یک URL معتبر را بررسی کنید، یک بار در dev و یک بار روی بیلد production پشت پروکسی. برای یک سایت واقعی، همچنین مطمئن شوید صفحات خطا در sitemap نیستند و canonical به خودشان نمی‌دهند.

## وقتی الگوی اولیه درست است

نمایش حالت خالی بدون خطا درست است وقتی نبودن داده انتظار می‌رود و URL قانونی است: صفحه‌ی جست‌وجوی بدون نتیجه، فهرست فیلترشده‌ی خالی یا بخش اختیاری یک صفحه‌ی بزرگ‌تر. این قاعده درباره‌ی URLهایی است که یک منبع واحد را مشخص می‌کنند. اگر URL آن را نام می‌برد و وجود ندارد، پاسخ باید همین را بگوید.

## منابع

- [Nuxt docs: Error Handling](https://nuxt.com/docs/4.x/getting-started/error-handling)
- [Nuxt docs: createError](https://nuxt.com/docs/4.x/api/utils/create-error)
- [Vue core releases](https://github.com/vuejs/core/releases)
- [Vite releases](https://github.com/vitejs/vite/releases)
- [Node.js: December 2026 security releases (pre-announcement)](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)
