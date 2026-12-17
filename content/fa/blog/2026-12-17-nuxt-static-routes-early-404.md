---
title: "Nuxt pro tip: enable experimental.staticRoutes and early404 for fixed route tables"
description: "Enable experimental.staticRoutes and early404 in Nuxt 4 to cache the server route matcher across requests and reject unmatched traffic before loading Vue."
date: 2026-12-17
cover: /images/blog/2026-12-17-nuxt-static-routes-early-404.svg
tags: [nuxt, pro-tip, performance, caching]
draft: false
---

بیشتر برنامه‌های پروداکشن Nuxt دارای یک جدول مسیر (Route Table) ثابت پس از اتمام بیلد هستند. با این وجود، به طور پیش‌فرض Nuxt همچنان به گونه‌ای اجرا می‌شود که گویی هر پلاگین یا درخواستی ممکن است مسیرها را در زمان اجرا (Runtime) تغییر دهد. شما این هزینه را از دو ناحیه پرداخت می‌کنید: سرور، تطبیق‌دهنده مسیر (Route Matcher) را در هر درخواست مجدداً می‌سازد، و ترافیک تطبیق‌داده‌نشده—لینک‌های خراب، پروب‌های API و اسکنرهای آسیب‌پذیری—پیش از رسیدن به وضعیت 404، اپلیکیشن Vue، پلاگین‌ها و میدلورهای شما را لود می‌کند.

در Nuxt 4، فعال کردن [`experimental.staticRoutes`](https://nuxt.com/docs/4.x/guide/going-further/experimental-features#staticroutes) و [`experimental.early404`](https://nuxt.com/docs/4.x/guide/going-further/experimental-features#early404) هر دو گلوگاه را زمانی که جدول مسیر شما در زمان بیلد مشخص است، از بین می‌برد.

## هزینه انعطاف‌پذیری مسیرها در زمان اجرا

بدون `staticRoutes`، نیوکست پشتیبانی از تغییرات مسیر در زمان اجرا را از طریق [`useRouter()`](https://nuxt.com/docs/4.x/api/composables/use-router) (`router.addRoute()`، `router.removeRoute()` و `router.clearRoutes()`) حفظ می‌کند. از آنجایی که جدول مسیر به عنوان یک ساختار قابل تغییر در نظر گرفته می‌شود، سرور نمی‌تواند یک تطبیق‌دهنده مسیر کامپایل‌شده واحد را بین درخواست‌های مختلف به اشتراک بگذارد.

در یک اپلیکیشن کوچک با تعداد انگشت‌شماری مسیر، این سربار در نویزها گم می‌شود. اما هنگامی که اپلیکیشن شما به چند صد صفحه رشد می‌کند، بازسازی تطبیق‌دهنده مسیر به ازای هر درخواست، تقریباً نیمی از زمان رندر سرور برای یک صفحه کوچک را به خود اختصاص می‌دهد.

هزینه دوم ناشی از URLهای تطبیق‌داده‌نشده است. هنگامی که درخواستی به `/wp-login.php` یا یک URL قدیمی بازاریابی ارسال می‌شود، مسیر پیش‌فرض Nuxt همچنان اپلیکیشن Vue را مقداردهی اولیه می‌کند، پلاگین‌ها را اجرا کرده و میدلور مسیر را پیش از کشف اینکه هیچ چیزی تطابق نداشته است، اجرا می‌کند.

تیم‌ها اغلب این ساختار پویا را با ثبت مسیرهای خاص در داخل یک پلاگین Nuxt یا ریدایرکت کردن مسیرهای ناشناخته از طریق میدلور مسیر تقویت می‌کنند:

```ts
// plugins/custom-routes.ts — forces runtime route mutability
export default defineNuxtPlugin(() => {
  const router = useRouter()

  router.addRoute({
    name: 'legacy-promo',
    path: '/promo-2026',
    component: () => import('~/components/LegacyPromo.vue'),
  })
})
```

```ts
// middleware/legacy-redirects.global.ts — relies on unknown paths booting the app
export default defineNuxtRouteMiddleware((to) => {
  if (to.path === '/old-pricing') {
    return navigateTo('/pricing', { redirectCode: 301 })
  }
})
```

هر دو الگو مانع از آن می‌شوند که Nuxt مسیرهای شما را در زمان بیلد به عنوان استاتیک در نظر بگیرد و اپلیکیشن را مجبور می‌کنند که در هر مسیر ناشناخته‌ای به طور کامل بوت شود.

## فریز کردن مسیرها در زمان بیلد با staticRoutes

اگر اپلیکیشن شما مسیرها را در زمان اجرا تغییر نمی‌دهد، `experimental.staticRoutes` را در `nuxt.config.ts` فعال کنید:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  experimental: {
    staticRoutes: true,
  },
})
```

فعال‌سازی `staticRoutes` سه کار انجام می‌دهد:

۱. **تطبیق‌دهنده مسیر سرور را یک بار به ازای هر آرایه `routes` مجزا می‌سازد**، نه به ازای هر درخواست. مستندات Nuxt اشاره می‌کند که در اپلیکیشن‌های با چند صد صفحه، این کار زمان سرور را برای صفحات کوچک تقریباً به نصف کاهش می‌دهد.
۲. **به طور خودکار `experimental.early404` را فعال می‌کند**، مگر اینکه به طور صریح `early404: false` را تنظیم کرده باشید.
۳. **APIهای تغییر مسیر در زمان اجرا را قفل می‌کند.** فراخوانی `router.addRoute()`، `router.removeRoute()` یا `router.clearRoutes()` یک خطا پرتاب می‌کند و این متدها از نوع خروجی TypeScript مربوط به `useRouter()` حذف می‌شوند تا فراخوانی‌های نامعتبر در طول توسعه با خطای بررسی نوع (Type-checking) مواجه شوند.

اگر به مسیرهای برنامه‌نویسی‌شده‌ای نیاز دارید که از فایل‌های موجود در پوشه `pages/` نمی‌آیند، آن‌ها را به جای استفاده از یک پلاگین زمان اجرا، در زمان بیلد با استفاده از هوک [`pages:extend`](https://nuxt.com/docs/4.x/api/advanced/hooks#nuxt-hooks-build-time) ثبت کنید:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  hooks: {
    'pages:extend'(pages) {
      pages.push({
        name: 'legacy-promo',
        path: '/promo-2026',
        file: '~/components/LegacyPromo.vue',
      })
    },
  },
  experimental: {
    staticRoutes: true,
  },
})
```

انتقال ثبت مسیر به داخل `pages:extend` این مسیرها را در خروجی بیلد قرار می‌دهد و به both تطبیق‌دهنده اشتراکی و کامپایل 404 در زمان بیلد اجازه می‌دهد تا آن‌ها را شامل شوند.

## نحوه ایزوله‌سازی ترافیک تطبیق‌داده‌نشده توسط early404

با فعال بودن `early404`—چه به صورت ضمنی از طریق `staticRoutes: true` و چه به صورت مستقیم از طریق `experimental.early404: true`—Nuxt تمام مسیرهای صفحات و مستعارها (Aliases) را در زمان بیلد به یک تطبیق‌دهنده مسیر استاتیک کامپایل می‌کند. درخواست‌های ورودی پیش از شروع رندر سمت سرور، با این تطبیق‌دهنده سنجیده می‌شوند.

هنگامی که یک مسیر با هیچ مسیر کامپایل‌شده‌ای تطابق پیدا نمی‌کند:

- **مقداردهی اولیه اپلیکیشن رد می‌شود.** Nuxt اپلیکیشن Vue، پلاگین‌ها یا میدلور مسیر را برای آن درخواست روی سرور لود نمی‌کند.
- **درخواست‌های غیر HTML با کمترین هزینه رد می‌شوند.** درخواست‌هایی که هدر `Accept: text/html` را ندارند—مانند کلاینت‌های API و بیشتر اسکنرهای خودکار—پاسخ خطای JSON را بدون بارگذاری اپلیکیشن دریافت می‌کنند، مگر اینکه `future.compatibilityVersion` روی `5` تنظیم شده باشد.
- **درخواست‌های HTML همچنان صفحه خطا را رندر می‌کنند.** مرورگرهایی که درخواست یک سند HTML گمشده را دارند، مستقیماً به سمت رندر سمت سرور صفحه خطای شما می‌روند بدون اینکه ابتدا پلاگین‌ها یا میدلورهای سطح اپلیکیشن اجرا شوند.
- **CDNها می‌توانند خطاهای 404 را کش کنند.** اگر یک [قانون مسیر `cache`](https://nuxt.com/docs/4.x/guide/concepts/rendering#hybrid-rendering) مسیر تطبیق‌داده‌نشده را پوشش دهد، Nuxt مقدار `maxAge` آن قانون را در هدر `Cache-Control` برای درخواست‌های `GET` و `HEAD` که به نتیجه نرسیده‌اند نیز اعلام می‌کند و به یک کش لبه (Edge Cache) یا CDN اجازه می‌دهد تا درخواست‌های مکرر برای URLهای مرده را جذب کند.

اگر تطبیق‌دهنده مسیر مشترک به ازای هر بیلد را از `staticRoutes` می‌خواهید بدون اینکه مدیریت 404 را تغییر دهید، می‌توانید `early404` را به طور صریح غیرفعال نگه دارید:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  experimental: {
    staticRoutes: true,
    early404: false,
  },
})
```

## مزایا و معایب و بازگشت‌های خودکار (Fallbacks)

از آنجا که هر دو گزینه تحت عنوان `experimental` قرار دارند، ممکن است APIها یا رفتار آن‌ها در نسخه‌های آینده Nuxt تغییر کند. فراتر از وضعیت آزمایشی، فعال کردن آن‌ها معایب رفتاری ملموسی را به همراه دارد که باید پیش از روشن کردن در محیط پروداکشن آن‌ها را بررسی کنید:

- **ریدایرکت‌های میدلور روی مسیرهای ناشناخته متوقف می‌شوند.** تحت `early404`، درخواست‌هایی که در تطبیق‌دهنده زمان بیلد مردود می‌شوند هرگز به میدلور مسیر نمی‌رسند. اگر URLهای قدیمی را در داخل میدلور سراسری (به جای قوانین سرور یا Nitro) ریدایرکت می‌کنید، آن ریدایرکت‌ها به خطای 404 تبدیل خواهند شد.
- **متد `router.addRoute()` در زمان اجرا دچار خطا می‌شود.** هر پلاگین یا کامپوننتی که `addRoute()`، `removeRoute()` یا `clearRoutes()` را فراخوانی کند تحت `staticRoutes` خطا پرتاب می‌کند. فعال کردن تنهای `early404` نیز `addRoute` را از تایپ‌های `useRouter()` حذف می‌کند تا ناسازگاری‌ها زودتر آشکار شوند.
- **تفاوت‌های نسخه سازگاری (Compatibility Version).** توجه داشته باشید که میانبر خطای JSON برای درخواست فاقد هدر `Accept: text/html` زمانی که `future.compatibilityVersion` برابر با `5` باشد، دور زده می‌شود.

Nuxt همچنین به طور خودکار `early404` را در شرایطی که یک تطبیق‌دهنده استاتیک زمان بیلد نمی‌تواند به درستی نمایانگر مسیرهای شما باشد، غیرفعال می‌کند:

- در طول توسعه محلی (Local Development).
- زمانی که `hashMode` فعال است.
- زمانی که یک صفحه همه‌کاره (Catch-all) در ریشه مانند `pages/[...slug].vue` وجود دارد، زیرا با هر مسیری تطابق پیدا می‌کند.
- زمانی که یک فایل سفارشی `app/router.options` ممکن است `routes` را تغییر دهد (یک خروجی پیش‌فرض که یک شیء ساده بدون کلید `routes` باشد سازگار باقی می‌ماند).

## چه زمانی باید رفتار پیش‌فرض را حفظ کرد

اگر معماری شما واقعاً به افزودن یا حذف تسک‌های Vue Router پس از بوت وابسته است، یا سایت شما به یک صفحه Catch-all ریشه‌ای مانند `pages/[...slug].vue` برای URLهای مدیریت‌شده توسط CMS اتکا دارد، یا منطق ریدایرکت قدیمی در داخل میدلور مسیر Vue به جای Nitro یا قوانین لبه قرار دارد، قابلیت تغییرپذیری مسیر در زمان اجرا را حفظ کنید. در هر حالت دیگری—به خصوص اپلیکیشن‌های محتوایی، SaaS و بازاریابی با صدها مسیر مبتنی بر فایل—روشن کردن `experimental.staticRoutes` کار سرور به ازای هر درخواست را کاهش می‌دهد و رانتایم SSR شما را در برابر ترافیک تطبیق‌داده‌نشده محافظت می‌کند.

## منابع

- [Experimental Features — Nuxt Documentation](https://nuxt.com/docs/4.x/guide/going-further/experimental-features)
- [Hybrid Rendering — Nuxt Documentation](https://nuxt.com/docs/4.x/guide/concepts/rendering#hybrid-rendering)
- [useRouter — Nuxt Documentation](https://nuxt.com/docs/4.x/api/composables/use-router)
- [Nuxt Hooks (Build Time) — Nuxt Documentation](https://nuxt.com/docs/4.x/api/advanced/hooks#nuxt-hooks-build-time)
