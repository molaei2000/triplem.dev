---
title: "نکته حرفه‌ای Nuxt: برای محافظت از صفحات به میدل‌ور سرور تکیه نکنید"
description: "میدل‌ور سرور Nuxt مسیرها را با حساسیت به حروف بزرگ و کوچک تطبیق می‌دهد در حالی که صفحات این‌گونه نیستند، و اسلش‌های انکودشده حتی حالت sensitive را دور می‌زنند. بررسی دسترسی را در مسیرهای API اعمال کنید."
date: 2026-12-28
cover: /images/blog/2026-12-28-nuxt-server-middleware-case-routing.svg
tags: [pro-tip, nuxt, security, routing, middleware, nitro]
draft: false
---

یک اشتباه رایج امنیتی در Nuxt این است که میدل‌ور سروری با محدوده‌ی مسیر مشخص را از طریق [`serverHandlers`](https://nuxt.com/docs/4.x/api/nuxt-config#serverhandlers) یا [`addServerHandler`](https://nuxt.com/docs/4.x/api/kit/server#addserverhandler) روی پیشوندی مثل `/admin` رجیستر کنید و تصور کنید صفحات متناظر در پوشه‌ی `app/pages/admin` محافظت می‌شوند. در نگاه اول تمیز به نظر می‌رسد: یک دروازه در سمت سرور قبل از اجرای SSR. اما در عمل، میدل‌ور سرور، روتر صفحات و قوانین مسیر (route rules) در Nuxt از سه رفتار مختلف برای تطبیق مسیر استفاده می‌کنند که راه را برای دور زدن‌های ساده از طریق بزرگی و کوچکی حروف (Casing) و انکود کردن URL باز می‌گذارد.

## الگوی مشکل‌ساز

پیکربندی‌ای را در نظر بگیرید که یک هندلر احراز هویت را در فایل `nuxt.config.ts` به `/admin` متصل می‌کند:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  serverHandlers: [
    {
      route: '/admin',
      handler: '~/server/middleware/require-admin',
    },
  ],
})
```

در این تنظیمات، یک درخواست به `/admin` به `~/server/middleware/require-admin` برخورد می‌کند. با این حال، تحت پیکربندی مسیریابی پیش‌فرض Nuxt، درخواست به `/Admin` یا `/ADMIN/report` کاملاً آن میدل‌ور را دور می‌زند اما همچنان صفحات `/admin` و `/admin/report` را رندر می‌کند.

## چرا Nitro و Vue Router روی مسیرها توافق ندارند؟

همان‌طور که در [راهنمای مسیریابی سفارشی Nuxt](https://nuxt.com/docs/4.x/guide/recipes/custom-routing) مستند شده است، این عدم تطابق ناشی از نحوه‌ی ارزیابی URLهای ورودی توسط هر لایه زمانی است که ویژگی `router.options.sensitive` فعال نباشد:

- **میدل‌ور سرور نسبت به بزرگی و کوچکی حروف حساس است (Case-sensitive).** ویژگی `route` روی هندلری که از طریق `serverHandlers` یا `addServerHandler` رجیستر شده، دقیقاً با همان بزرگی و کوچکی حروف تطبیق داده می‌شود. مسیر `/admin` با `/Admin` یا `/ADMIN/report` تطابق پیدا نمی‌کند.
- **مسیریابی صفحات به طور پیش‌فرض نسبت به حروف حساس نیست.** Vue Router مسیرهای `/Admin` و `/ADMIN/report` را با `pages/admin/index.vue` و `pages/admin/report.vue` تطبیق داده و آن‌ها را به طور عادی رندر می‌کند.
- **قوانین مسیر (Route rules) حروف هر دو طرف را به کوچک تبدیل می‌کنند (Lowercase).** مگر اینکه `router.options.sensitive` برابر با `true` باشد، Nuxt [قوانین مسیر](https://nuxt.com/docs/4.x/guide/concepts/rendering#route-rules) را با کوچک کردن حروف هم مسیر درخواست ورودی و هم الگوی قانون، تطبیق می‌دهد. یک قانون برای `/products/**` روی `/Products/ABC1` اعمال می‌شود، که این واقعیت را که میدل‌ور سرور روی `/products` اعمال نمی‌شود، بیشتر پنهان می‌کند.

نتیجه یک مرز نامتقارن است: قوانین مسیر و Vue Router حروف را نرمال‌سازی می‌کنند، در حالی که میدل‌ور سرور محدود به مسیر، حساسیت دقیق به حروف را اعمال می‌کند.

## چرا `router.options.sensitive` همچنان کافی نیست

ممکن است تلاش کنید با روشن کردن تطابق حساس به حروف بزرگ و کوچک در Vue Router، این خلاء را پر کنید. در اینجا به دو تله‌ی پیکربندی توجه کنید:

اول اینکه، `sensitive` متعلق به زیرمجموعه‌ای از [گزینه‌های روتر](https://nuxt.com/docs/4.x/api/nuxt-config#router) قابل سریال‌سازی با JSON است (`linkActiveClass` ،`linkExactActiveClass` ،`end` ،`sensitive` ،`strict` ،`hashMode` و `scrollBehaviorType`) که حتماً باید درون `nuxt.config.ts` قرار گیرند. اگر `sensitive` را داخل `app/router.options.ts` تنظیم کنید، بیلد Nuxt با خطا مواجه می‌شود:

```ts
// nuxt.config.ts — معتبر
export default defineNuxtConfig({
  router: {
    options: {
      sensitive: true,
    },
  },
})
```

```ts
// app/router.options.ts — اگر `sensitive` را اینجا تنظیم کنید، بیلد را خراب می‌کند
import type { RouterConfig } from '@nuxt/schema'

export default {
  // ویژگی `sensitive` را در این فایل تنظیم نکنید
} satisfies RouterConfig
```

(اگر ویژگی `future.compatibilityVersion: 5` را فعال کنید، Nuxt پیش‌فرض را برعکس می‌کند تا مسیریابی نسبت به حروف حساس باشد تا با مسیرهای سرور مطابقت پیدا کند، و برای غیرفعال کردن آن باید `router.options.sensitive: false` را تنظیم کنید.)

دوم — و مهم‌تر از همه — تنظیم کردن `router.options.sensitive: true` فقط واریانت‌های حروف را اصلاح می‌کند، **نه اسلش‌های انکود شده را**. میدل‌ور سروری که برای `/admin/reports` رجیستر شده است، برای درخواستی به صورت `/admin%2Freports` اجرا نخواهد شد. در همین حال، یک مسیریابی صفحه از نوع catch-all پارامتر دیکود شده‌ی `admin/reports` را دریافت کرده و رندر می‌کند. از آنجا که انکود کردن URL و دیکود کردن مسیر در سراسر تطبیق‌دهنده‌ی هندلر سرور و روتر صفحات به شکل‌های متفاوتی انجام می‌شود، میدل‌ور سرورِ محدود به مسیر، همچنان یک مرز دسترسی غیرقابل اعتماد برای صفحات باقی می‌ماند.

## الگوی بهبودیافته: اعطای دسترسی (Authorization) در داخل مسیرهای داده

برای محافظت از مسیرهای صفحات، به پیشوندهای مسیر میدل‌ور سرور اتکا نکنید. داده‌های حساس و عملیات دارای سطح دسترسی را از بدنه‌ی صفحه‌ی احراز هویت‌نشده دور نگه دارید، و بررسی‌های احراز هویت و مجوز را مستقیماً در داخل مسیرهای سرور یا اندپوینت‌های API که داده‌های محافظت‌شده را برمی‌گردانند، اعمال کنید.

اگر همچنین می‌خواهید رفتار ثابتی در خصوص بزرگی و کوچکی حروف در صفحات، قوانین مسیر و هندلرهای سرور داشته باشید، اعتبارسنجی در سطح مسیر را با `router.options.sensitive: true` در فایل `nuxt.config.ts` جفت کنید — فقط به `router.options.sensitive` به چشم یک تنظیمات متعارف‌سازی URL (Canonicalization) نگاه کنید تا یک مرز امنیتی:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  router: {
    options: {
      sensitive: true,
    },
  },
})
```

هنگام ممیزی پیکربندی مسیریابی سفارشی، مرز بین `app/router.options.ts` و هوک‌های زمان بیلد را نیز واضح نگه دارید:

- از `nuxt.config.ts` (بخش `router.options`) برای گزینه‌های قابل سریال‌سازی مانند `sensitive` ،`strict` ،`hashMode` یا `scrollBehaviorType` استفاده کنید.
- زمانی که به توابع غیرقابل سریال‌سازی مانند `history` یا `routes` سفارشی نیاز دارید، از `app/router.options.ts` استفاده کنید. به خاطر داشته باشید که مسیرهای بازگردانده شده از `router.options.ts` با متادیتای `definePageMeta` از کامپوننت‌های هدف خود غنی **نمی‌شوند**.
- هنگام افزودن یا فیلتر کردن مسیرهایی که نیاز به استخراج `definePageMeta` دارند، از هوک زمان بیلد `pages:extend` (یا [`extendPages` / `extendRouteRules`](https://nuxt.com/docs/4.x/api/kit/pages) در یک ماژول Nuxt) استفاده کنید.
- اگر ماژولی گزینه‌های روتر را از طریق `pages:routerOptions` رجیستر می‌کند، گزینه‌ی `optional: true` را پاس دهید مگر اینکه قصد داشته باشید مسیریابی مبتنی بر صفحه را زمانی که هیچ پوشه‌ی `pages` استفاده نشده است، به زور فعال کنید.

## مزایا و معایب و زمانی که الگوی اصلی همچنان مناسب است

اجرای `router.options.sensitive: true` عدم تطابق‌های خاموش حروف را بین قوانین مسیر، Vue Router و هندلرهای سرور از بین می‌برد، که دیباگ کردن قوانین کشینگ و رفتار میدل‌ور را ساده‌تر می‌کند. نکته‌ی منفی، سخت‌گیرانه‌تر شدن مدیریت URL است: لینک‌های ورودی با ترکیبی از حروف بزرگ و کوچک (مانند برخورد `/Products/ABC1` با قانون مسیر `/products/**`) از تطابق باز خواهند ایستاد، مگر اینکه صراحتاً ریدایرکت یا متعارف‌سازی را مدیریت کنید. در سایت‌های محتوا‌محور یا بازاریابی که با `future.compatibilityVersion: 5` اجرا می‌شوند، اگر لینک‌های خارجی به طور منظم در حروف متفاوت هستند و هیچ فرض امنیتی روی بزرگی و کوچکی حروف مسیر قرار ندارد، تنظیم `router.options.sensitive: false` همچنان انتخاب درست است.

میدل‌ور سرور محدود به مسیر که از طریق `serverHandlers` یا `addServerHandler` رجیستر شده است، همچنان برای مسائل غیرامنیتی و برش‌عرضی (cross-cutting) مفید است — مانند الصاق هدرها یا ابزارگذاری پیشوندهای خاص API — به شرطی که هر اندپوینتی که داده‌های محافظت‌شده را برمی‌گرداند، به تنهایی نشست (Session) و مجوزهای فرستنده‌ی درخواست را تایید کند.

## منابع

- [راهنمای مسیریابی سفارشی Nuxt](https://nuxt.com/docs/4.x/guide/recipes/custom-routing)
- [پیکربندی Nuxt: `router`](https://nuxt.com/docs/4.x/api/nuxt-config#router)
- [پیکربندی Nuxt: `serverHandlers`](https://nuxt.com/docs/4.x/api/nuxt-config#serverhandlers)
- [کیت Nuxt: `addServerHandler`](https://nuxt.com/docs/4.x/api/kit/server#addserverhandler)
- [کیت Nuxt: ابزارهای کمکی صفحات](https://nuxt.com/docs/4.x/api/kit/pages)
- [حالت‌های رندر Nuxt: قوانین مسیر](https://nuxt.com/docs/4.x/guide/concepts/rendering#route-rules)
