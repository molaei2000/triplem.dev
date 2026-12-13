---
title: "نکته حرفه‌ای Nuxt: تنظیم هدرهای SSR با useResponseHeader و توجه به ترتیب middleware و ناوبری‌های سمت کلاینت"
description: "از کامپوزبل useResponseHeader در Nuxt (نسخه v3.14 به بعد) برای تنظیم هدرهای HTTP سرور از صفحات، کامپوننت‌ها و middleware استفاده کنید و از دام‌های بازنویسی و SPA دوری کنید."
date: 2026-12-13
cover: /images/blog/2026-12-13-nuxt-use-response-header.svg
tags: [nuxt, pro-tip, middleware, caching]
draft: false
---

وقتی یک مسیر SSR در Nuxt به هدرهای پاسخ HTTP پویا نیاز دارد—مانند دستورالعمل‌های `Cache-Control` برای هر صفحه، قوانین `X-Robots-Tag` مبتنی بر داده‌های دریافت‌شده، یا تگ‌های تشخیصی برای یک CDN—تیم‌ها اغلب به سراغ handlerهای سفارشی سرور یا تکرار منطق تطبیق مسیر (route-matching) در خارج از اپلیکیشن Vue می‌روند. در مقابل، توسعه‌دهندگانی که از [`useResponseHeader`](https://nuxt.com/docs/4.x/api/composables/use-response-header) (موجود از نسخه Nuxt v3.14 به بعد) استفاده می‌کنند، به دفعات به دو مشکل ظریف در محیط پروداکشن برمی‌خورند: بازنویسی‌های ناخواسته در میان middlewareها و کامپوننت‌های تودرتو، و منطق تنظیم هدری که هنگام ناوبری سمت کلاینت در سکوت هیچ کاری انجام نمی‌دهد.

## جایگاه `useResponseHeader` در کدهای یونیورسال

[`useResponseHeader`](https://nuxt.com/docs/4.x/api/composables/use-response-header) که در لایه کامپوزبل‌های SSR در Nuxt ([`packages/nuxt/src/app/composables/ssr.ts`](https://github.com/nuxt/nuxt/blob/main/packages/nuxt/src/app/composables/ssr.ts)) پیاده‌سازی شده است، به شما اجازه می‌دهد یک هدر پاسخ HTTP سرور را مستقیماً از داخل صفحات، کامپوننت‌ها، پلاگین‌ها و [middlewareهای مسیر](https://nuxt.com/docs/4.x/directory-structure/app/middleware) متصل (bind) کنید. به جای تقسیم کردن آگاهی از مسیر بین یک لایه مجزای سرور و درخت Vue، کافی است یک مرجع واکنش‌پذیر (reactive handle) برای نام هدر درخواست کنید و مقدار `.value` آن را تنظیم نمایید:

```vue
<!-- app/pages/articles/[slug].vue -->
<script setup lang="ts">
const robotsHeader = useResponseHeader('X-Robots-Tag')

// Value computed from route data or runtime state during SSR
const isArchived = true
if (isArchived) {
  robotsHeader.value = 'noindex, nofollow'
}
</script>

<template>
  <article>
    <h1>Archived Article</h1>
  </article>
</template>
```

از آنجا که فراخوانی این کامپوزبل در کدهای یونیورسال امن است، دیگر نیازی به فایل‌های مجزای مختص سرور صرفاً برای پیوست کردن هدری که به داده‌های واکشی‌شده در `<script setup>` وابسته است، ندارید. با این حال، این راحتی با محدودیت‌هایی در ترتیب اجرا و مرزهای رندرینگ همراه است که در کدبیس‌های بزرگ‌تر اهمیت پیدا می‌کنند.

## اشتباه اول: پراکنده کردن نوشتن هدرها در middleware و کامپوننت‌های برگ

یک الگوی رایج در اپلیکیشن‌های رو‌به‌رشد Nuxt، تنظیم یک هدر پایه در [middleware مسیر](https://nuxt.com/docs/4.x/directory-structure/app/middleware) و اجازه دادن به صفحات یا کامپوننت‌های UI مشترک برای تغییر مستقل هدرها است.

```ts
// app/middleware/cache-defaults.global.ts
export default defineNuxtRouteMiddleware(() => {
  const cacheControl = useResponseHeader('Cache-Control')
  cacheControl.value = 'public, max-age=300'
})
```

```vue
<!-- app/components/FeatureBanner.vue -->
<script setup lang="ts">
// Problematic: a nested UI component quietly overwrites the route's caching policy
const cacheControl = useResponseHeader('Cache-Control')
cacheControl.value = 'private, no-store'
</script>
```

در اینجا دو مشکل به وجود می‌آید:

1. **منطق «آخرین نوشتن برنده است» (Last-write-wins):** فراخوانی `useResponseHeader('Cache-Control')` در نقاط متعدد به یک ورودی هدر واحد اشاره می‌کند. middleware پیش از setup صفحه اجرا می‌شود و کامپوننت‌های والد پیش از کامپوننت‌های فرزند اجرا می‌شوند. مقداردهی مستقیم به `.value` به جای ادغام دستورالعمل‌ها، هر مقداری را که پیش‌تر تنظیم شده باشد جایگزین می‌کند.
2. **قابلیت ردیابی و ممیزی ضعیف:** وقتی یک کامپوننت عمیقاً تودرتو به عنوان اثر جانبیِ رندرینگ، هدرهای HTTP را تغییر می‌دهد، خطایابیِ اینکه چرا کشینگ یک مسیر در محیط پروداکشن ناگهان در CDN متوقف شده است، به جای بررسی یک مرز مسیر مشخص، نیازمند ردیابی کل درخت کامپوننت‌ها خواهد بود.

### الگوی بهبودیافته

مالکیت هدرها را در مرزهای صریح مسیر نگه دارید—middleware مسیر برای مقادیر پیش‌فرض فراگیر (cross-cutting) و کامپوننت‌های صفحه در سطح بالا (یا کامپوزبل‌های اختصاصی که مستقیماً توسط صفحات فراخوانی می‌شوند) برای بازنویسی‌های خاص هر مسیر. هنگامی که هم middleware و هم صفحات یک هدر را تغییر می‌دهند، ترکیب یا اولویت را صریح و شفاف کنید:

```ts
// app/middleware/cache-defaults.global.ts
export default defineNuxtRouteMiddleware((to) => {
  const cacheControl = useResponseHeader('Cache-Control')

  // Apply a baseline only when no stricter policy has been assigned
  if (!cacheControl.value) {
    cacheControl.value = to.meta.requiresAuth
      ? 'private, no-store'
      : 'public, max-age=300'
  }
})
```

```vue
<!-- app/pages/account/billing.vue -->
<script setup lang="ts">
definePageMeta({ requiresAuth: true })

// Or override deliberately at the page boundary when the policy depends on fetched data
const cacheControl = useResponseHeader('Cache-Control')
cacheControl.value = 'private, no-store'
</script>
```

اگر یک کامپوننت فرزند شرطی را کشف کرد که بر پاسخ تأثیر می‌گذارد (برای مثال، داده‌های شخصی‌سازی‌شده در یک ویجت)، به جای تغییر دادن هدرهای پاسخ از درون کامپوننت‌های نمایشی قابل استفاده مجدد، آن نیاز را از طریق متادیتای صفحه، یک کامپوزبل مشترک تحت مالکیت صفحه، یا propهای صریح به سطح بالاتر منتقل کنید.

## اشتباه دوم: انتظار اجرای `useResponseHeader` در ناوبری‌های سمت کلاینت

از آنجا که `useResponseHeader` در کدهای یونیورسال در کنار صفحات و `defineNuxtRouteMiddleware` قرار دارد، به سادگی ممکن است فراموش شود که این ابزار تنها بر یک پاسخ واقعی HTTP از سمت سرور اثر می‌گذارد.

یک middleware یا صفحه را در نظر بگیرید که برای هر بار بازدید مسیر، یک هدر سفارشی تنظیم می‌کند:

```ts
// app/middleware/tenant-header.ts
export default defineNuxtRouteMiddleware((to) => {
  const tenantHeader = useResponseHeader('X-Tenant-Scope')
  tenantHeader.value = String(to.params.tenant ?? 'default')
})
```

در درخواست اولیه سند SSR به `/acme/dashboard`، سرور middleware را اجرا می‌کند، هدر `X-Tenant-Scope: acme` را به پاسخ HTML پیوست می‌کند و آن را به مرورگر برمی‌گرداند. سپس وقتی کاربر روی یک لینک داخلی به `/globex/dashboard` کلیک می‌کند، Nuxt یک ناوبری سمت کلاینت انجام می‌دهد. middleware در مرورگر اجرا می‌شود، `tenantHeader.value` در حافظه مقداردهی می‌شود و هیچ درخواست HTTP جدیدی برای سند به سرور Nuxt ارسال نمی‌شود—یعنی برای آن ناوبری هیچ هدر پاسخی با نام `X-Tenant-Scope` صادر نمی‌گردد.

این تمایز به دو دلیل اهمیت دارد:

- **مشاهده‌پذیری (Observability) و آنالیتیکس:** برای هدرهای تله‌متری که انتظار دارید در هر بازدید صفحه آن‌ها را بررسی کنید، به `useResponseHeader` متکی نشوید؛ شما این هدرها را فقط در بارگذاری‌های کامل (hard loads) و برخوردهای اولیه SSR خواهید دید.
- **مرزهای امنیت و کش:** اگر پروکسی‌های پایین‌دستی یا کدهای سمت کلاینت فرض کنند هدری که توسط `useResponseHeader` تنظیم شده نشان‌دهنده وضعیت *فعلی* مسیر سمت کلاینت است، جابه‌جایی‌های SPA آن فرض را منقضی و نادرست می‌کنند.

## مصالحه‌ها (Trade-offs): چه زمانی از `useResponseHeader` در برابر لایه‌های دیگر استفاده کنیم

`useResponseHeader` زمانی بهترین عملکرد را دارد که یک هدر پاسخ HTTP روی یک سند HTML رندرشده با SSR به منطق زمان اجرا (runtime) درون اپلیکیشن Nuxt شما وابسته باشد—مانند مقادیر استخراج‌شده از داده‌های واکشی‌شده صفحه، پارامترهای مسیر، یا وضعیت پلاگین—و بخواهید آن منطق به جای نگهداری در یک فایل مجزای سرور، در کنار صفحه یا [middleware مسیر](https://nuxt.com/docs/4.x/directory-structure/app/middleware) قرار بگیرد.

این ابزار در سه حالت انتخاب اشتباهی است:

1. **هدرهای ایستا و مبتنی بر مسیر در سراسر مسیرهای متعدد:** هدرهای امنیتی، سیاست‌های CORS، یا قوانین ثابت کشینگ فایل‌های ایستا که به داده‌های کامپوننت یا صفحه وابسته نیستند، متعلق به لایه سرور، edge یا پروکسی معکوس (reverse-proxy) هستند؛ جایی که فایل‌های استاتیک و endpointهای API را نیز که هرگز رندرینگ Vue را اجرا نمی‌کنند، پوشش می‌دهند.
2. **مسیرهای پیش‌رندرشده (Prerendered) یا میزبانی‌شده به صورت ایستا:** اگر یک مسیر صرفاً به عنوان HTML ایستا از object storage یا یک CDN سرو شود بدون آنکه در هر درخواست به سرور Nuxt برخورد کند، فراخوانی‌های `useResponseHeader` در زمان سرور به ازای هر بازدیدکننده اجرا نمی‌شوند؛ رفتار هدر به چیزی بستگی دارد که میزبان استاتیک یا CDN شما ارائه می‌دهد.
3. **endpointهای API و غیر HTML:** کامپوزبل `useResponseHeader` لایه کامپوزبل‌های SSR اپلیکیشن Nuxt (`packages/nuxt/src/app/composables/ssr.ts`) را هدف قرار می‌دهد، نه endpointهای مستقل سرور در خارج از چرخه حیات اپلیکیشن Vue را.

استفاده از `useResponseHeader` در این چارچوب‌ها—در سطح middleware یا صفحه، و منحصراً برای پاسخ‌های سند SSR—تکرار منطق تطبیق مسیر در سرور را بدون پنهان کردن رفتار HTTP در لایه‌های درونی درخت UI از بین می‌برد.

## منابع

- [مستندات Nuxt: `useResponseHeader`](https://nuxt.com/docs/4.x/api/composables/use-response-header)
- [مستندات Nuxt: دایرکتوری `app/middleware`](https://nuxt.com/docs/4.x/directory-structure/app/middleware)
- [کد منبع Nuxt: `packages/nuxt/src/app/composables/ssr.ts`](https://github.com/nuxt/nuxt/blob/main/packages/nuxt/src/app/composables/ssr.ts)
