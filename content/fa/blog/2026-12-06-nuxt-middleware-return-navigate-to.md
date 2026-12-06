---
title: "نکته‌ی Nuxt: navigateTo را در میدل‌ور مسیر return کنید و انتظار داشته باشید در اولین بارگذاری دو بار اجرا شود"
description: "میدل‌وری که navigateTo را صدا می‌زند ولی return نمی‌کند کار درستی نمی‌کند. قرارداد بازگشتی، اجرای دوباره روی سرور و کلاینت و محافظ حلقه‌ی ریدایرکت را ببینید."
date: 2026-12-06
cover: /images/blog/2026-12-06-nuxt-middleware-return-navigate-to.svg
tags: [nuxt, pro-tip, middleware]
draft: false
---

در ۷۲ ساعت گذشته چیز پایدار و مهمی منتشر نشد. تازه‌ترین بیلدهای Vue یک release candidate از نسخه‌ی 3.6 و یک پچ از 3.5 هستند و تازه‌ترین انتشار Nuxt که پیدا کردم یک پچ از 4.7 است. هیچ‌کدام ارزش یک مقاله را ندارند، پس امروز یک نکته‌ی عملی درباره‌ی میدل‌ور مسیر (route middleware) می‌نویسم؛ جایی که سه اشتباه کوچک عامل بیشتر باگ‌هاست: return نکردن ریدایرکت، فرض اینکه کد فقط در مرورگر اجرا می‌شود، و ریدایرکت بدون محافظ.

## اشتباه رایج

یک گارد احراز هویت که شبیه یک handler در Express یا `beforeEach` در vue-router با `next()` نوشته شده است:

```ts
// app/middleware/auth.ts
export default defineNuxtRouteMiddleware((to) => {
    const { loggedIn } = useUserSession();

    if (!loggedIn.value) {
        navigateTo("/login"); // result discarded
    }

    // falls through: the original navigation continues
});
```

[مستندات route middleware](https://nuxt.com/docs/4.x/directory-structure/app/middleware) صریح می‌گویند میدل‌ور آرگومان `next()` ندارد: با _return کردن_ یک مقدار ریدایرکت یا لغو می‌کنید و برنگرداندن چیزی یعنی ناوبری ادامه پیدا کند. [مستندات `navigateTo`](https://nuxt.com/docs/4.x/api/utils/navigate-to) هم همین را تکرار می‌کنند: نتیجه‌اش را همیشه `await` یا `return` کنید و در میدل‌ور مسیر باید آن را return کنید، وگرنه ممکن است رفتار غیرمنتظره ببینید.

کد بالا همین خطاست: گارد در review درست به نظر می‌رسد، اما تابع چیزی برنمی‌گرداند و طبق مستندات یعنی «ناوبری ادامه یابد». رفتار را در اپ خودتان بررسی کنید، چون مستندات فقط از «رفتار غیرمنتظره» حرف می‌زنند.

## الگوی بهتر

یکی از سه نتیجه‌ای را برگردانید که مستندات فهرست کرده‌اند: هیچ، `navigateTo(...)` یا `abortNavigation(...)`.

```ts
// app/middleware/auth.ts
export default defineNuxtRouteMiddleware((to) => {
    const { loggedIn } = useUserSession();

    if (!loggedIn.value) {
        return navigateTo({ path: "/login", query: { redirect: to.fullPath } });
    }
});
```

طبق مستندات، `navigateTo` روی سرور با یک ریدایرکت به کد `redirectCode` (پیش‌فرض `302`) پاسخ می‌دهد و روی کلاینت مسیر جدید را در Vue Router push می‌کند، مگر اینکه `replace: true` بدهید. `redirectCode: 301` را فقط برای جابه‌جایی دائمی بدهید.

`abortNavigation()` راه خروج دوم است. ناوبری را متوقف می‌کند و `abortNavigation(error)` آن را با خطا رد می‌کند؛ وقتی جواب «۴۰۳» است و نه «برو جای دیگر»، انتخاب درست همین است:

```ts
export default defineNuxtRouteMiddleware((to) => {
    if (to.params.id === "1") {
        return abortNavigation(createError({ statusCode: 403, statusMessage: "Forbidden" }));
    }
});
```

مستندات می‌گویند مقادیر بازگشتی دیگر vue-router ممکن است فعلاً کار کنند اما در نسخه‌های آینده خراب شوند؛ پس به همین توابع کمکی پایبند بمانید.

## روی سرور اجرا می‌شود و دوباره روی کلاینت

نکته‌ی دوم: در سایت‌های رندرشده روی سرور یا generate‌شده، میدل‌ور صفحه‌ی اول هم هنگام رندر سرور و هم دوباره روی کلاینت هنگام hydration اجرا می‌شود. دو نتیجه دارد.

**اثرهای جانبی دوبار اجرا می‌شوند.** ارسال رویداد آنالیتیکس، افزایش یک شمارنده یا fetch که چیزی را تغییر می‌دهد، در اولین بارگذاری یک‌بار از هر طرف اجرا می‌شود. اگر کار فقط به یک طرف تعلق دارد، مستندات این محافظ‌ها را نام برده‌اند: `import.meta.server`، `import.meta.client` یا `nuxtApp.isHydrating` همراه با `nuxtApp.payload.serverRendered`.

```ts
export default defineNuxtRouteMiddleware(() => {
    if (import.meta.server) return; // skip the SSR pass

    // client-only check, e.g. something that reads localStorage
});
```

اما درباره‌ی این return زودهنگام برای گاردهایی که از محتوا محافظت می‌کنند محتاط باشید. رد کردن پاس سرور یعنی سرور صفحه‌ی محافظت‌شده را رندر می‌کند و ریدایرکت فقط بعد از hydration رخ می‌دهد. برای مجوزدهی، بررسی را روی هر دو طرف اجرا کنید و مطمئن شوید داده‌ای که می‌خواند (مثلاً کوکی نشست) روی سرور هم در دسترس است.

**صفحه‌ی خطا هم میدل‌ور را اجرا می‌کند.** مستندات می‌گویند صفحه‌ی خطا یک بارگذاری جداگانه است و میدل‌ور حتی بعد از خطای سرور دوباره اجرا می‌شود. اگر میدل‌ور شما کاربر احراز نشده را ریدایرکت می‌کند، ممکن است با همان صفحه‌ی خطایی که به آن رسیده درگیر شود. `useError` نشان می‌دهد الان خطایی در حال رسیدگی است یا نه، تا زود خارج شوید.

## از `to` و `from` استفاده کنید، نه `useRoute()`

مستندات توصیه می‌کنند داخل میدل‌ور مسیر را از آرگومان‌های `to` و `from` بخوانید و می‌گویند `useRoute()` آنجا قابل اتکا نیست. همین هشدار درباره‌ی کامپوزبل‌هایی هم صادق است که داخلشان `useRoute()` صدا می‌زنند؛ مسیر را به‌جای آن به‌صورت آرگومان بدهید.

## جلوی حلقه‌ی ریدایرکت را بگیرید

مستندات توصیه می‌کنند قبل از ریدایرکت `to.path` را بررسی کنید. گاردی که همه را به `/login` می‌فرستد، وقتی مقصد خودِ `/login` است هم اجرا می‌شود:

```ts
export default defineNuxtRouteMiddleware((to) => {
    const { loggedIn } = useUserSession();

    if (!loggedIn.value && to.path !== "/login") {
        return navigateTo("/login");
    }
});
```

بدون بررسی `to.path`، ریدایرکت دوباره میدل‌ور را اجرا می‌کند و دوباره ریدایرکت می‌کند.

## ترتیب و دامنه

چند قاعده که تعیین می‌کند گارد کجا بنشیند، همه از مستندات میدل‌ور:

- میدل‌ور سراسری (`*.global.ts`) در هر تغییر مسیر و به ترتیب الفبایی نام فایل اجرا می‌شود. میدل‌ور صفحه بعد از آن و به ترتیب آرایه اجرا می‌شود.
- برای کنترل ترتیب میدل‌ورهای سراسری، به نام فایل‌ها پیشوند عددی با صفر پُرشده بدهید: `01.setup.global.ts` و `02.analytics.global.ts`. نام‌ها به‌صورت رشته مرتب می‌شوند، پس `10.` قبل از `2.` می‌آید.
- میدل‌ور نام‌دار وقتی صفحه با `definePageMeta({ middleware: "auth" })` به آن اشاره کند به‌صورت ناهمگام بارگذاری می‌شود. نام‌ها به kebab-case تبدیل می‌شوند و فقط فایل‌های سطح بالا یا فایل‌های `index` در زیرپوشه‌ها ثبت می‌شوند.
- هوک `pages:extend` می‌تواند `page.meta.middleware` را تنظیم کند و در آن صورت، آنچه صفحه در `definePageMeta` اعلام کرده بود را بازنویسی می‌کند.

میدل‌ور نام‌دار متصل به صفحه‌هایی که به آن نیاز دارند را به یک گارد سراسری پر از بررسی مسیر ترجیح دهید. فایل سراسری‌ای که با `if (to.path.startsWith(...))` شروع می‌شود در واقع یک route rule مبدل است که روی هر ناوبری اجرا می‌شود.

## مصالحه‌ها و جاهایی که الگوی اول درست است

- صدا زدن `navigateTo` داخل `<script setup>` یک کامپوننت حالت دیگری است. مستندات می‌گویند بقیه‌ی اسکریپت را متوقف نمی‌کند، مگر اینکه `experimental.navigateToEarlyReturn` فعال باشد؛ پس آن را `await` کنید و در مسیر کد خودتان return کنید.
- `navigateTo` را نمی‌توان در روت‌های Nitro به کار برد؛ مستندات آنجا `sendRedirect` از h3 را معرفی می‌کنند. میدل‌ور مسیر مرز امنیتی API شما نیست: روت‌های سرور را جداگانه محافظت کنید.
- آدرس‌های خارجی خطا می‌دهند مگر `external: true` بدهید. وقتی مقصد از query parameter می‌آید این یک ویژگی است: مقدار `redirect` را قبل از تحویل اعتبارسنجی کنید، وگرنه یک open redirect ساخته‌اید.
- میدل‌وری که ریدایرکت نمی‌کند و فقط state می‌خواند، مثل تنظیم یک layout یا پرچم، لازم نیست چیزی برگرداند. باگ مختص کدی است که قصد ریدایرکت دارد.

## منابع

- [Route middleware (Nuxt docs)](https://nuxt.com/docs/4.x/directory-structure/app/middleware)
- [navigateTo (Nuxt docs)](https://nuxt.com/docs/4.x/api/utils/navigate-to)
- [vuejs/core releases](https://github.com/vuejs/core/releases)
- [nuxt/nuxt releases](https://github.com/nuxt/nuxt/releases)
