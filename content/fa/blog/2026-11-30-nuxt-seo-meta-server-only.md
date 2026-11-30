---
title: "نکته حرفه‌ای Nuxt: useSeoMeta ایستا را با import.meta.server محافظت کنید و getter را برای چیزهای واقعاً متغیر نگه دارید"
description: "بیشتر تگ‌های سئو بعد از بارگذاری تغییر نمی‌کنند. useSeoMeta ایستا را فقط روی سرور اجرا کنید، getter را برای state واقعی نگه دارید و هزینه‌اش در مرورگر را بدانید."
date: 2026-11-30
cover: /images/blog/2026-11-30-nuxt-seo-meta-server-only.svg
tags: [nuxt, pro-tip, seo, performance]
draft: false
---

در ۷۲ ساعت گذشته چیز پایدار و قابل‌توجهی منتشر نشده است. جدیدترین مورد Vue همچنان پیش‌انتشار 3.6.0-rc.17 است و آخرین نوشته وبلاگ Nuxt همان 4.7 است. نسخه‌های کاندید ارزش مقاله ندارند، پس امروز یک نکته درباره متادیتا در Nuxt داریم: چطور برای تگ‌هایی که هرگز تغییر نمی‌کنند هزینه سمت کلاینت نپردازیم.

## اشتباه رایج

بیشتر صفحه‌ها یک‌بار `useSeoMeta` را با چند رشته ایستا صدا می‌زنند: description، `robots`، `ogImage` و `twitterCard`. کار می‌کند، اما همین فراخوانی در مرورگر هم، هنگام hydration و در هر ناوبری سمت کلاینت به آن صفحه، اجرا می‌شود و entryهای head می‌سازد، در حالی که خزنده‌ها همه را در HTML سرور گرفته‌اند.

```vue
<script setup lang="ts">
// Runs on the server AND again in the browser
useSeoMeta({
    robots: "index, follow",
    description: "Static description that never changes",
    ogImage: "https://example.com/image.png",
    twitterCard: "summary_large_image",
});
</script>
```

[مستندات `useSeoMeta`](https://nuxt.com/docs/4.x/api/composables/use-seo-meta) می‌گویند بیشتر تگ‌های سئو به reactivity نیاز ندارند، چون خزنده‌های موتور جستجو عمدتاً بارگذاری اولیه صفحه را می‌خوانند. برای تگ‌های ایستا یک guard فقط‌سرور پیشنهاد می‌شود.

## الگوی بهتر

تگ‌های ایستا را داخل `import.meta.server` بگذارید و فقط تگ‌های واقعاً reactive را بیرون آن نگه دارید:

```vue
<script setup lang="ts">
if (import.meta.server) {
    useSeoMeta({
        robots: "index, follow",
        description: "Static description that does not need reactivity",
        ogImage: "https://example.com/image.png",
    });
}

const dynamicTitle = ref("My title");
useSeoMeta({
    title: () => dynamicTitle.value,
    ogTitle: () => dynamicTitle.value,
});
</script>
```

این همان مثال مستندات است و مسئله را تمیز تقسیم می‌کند. مقدارهای ایستا یک‌بار و در SSR، جایی که خروجی اهمیت دارد، محاسبه می‌شوند. هر چیزی که به state بستگی دارد از getter استفاده می‌کند، که فرم نشان‌داده‌شده در مستندات برای مقدارهای reactive است (برای یک مقدار، `ref` ساده هم کار می‌کند، مثل `title`).

مستندات همچنین می‌گویند `useServerSeoMeta` به نفع همین رویکرد منسوخ شده است؛ پس اگر کد قدیمی‌تری با آن دارید، guard جایگزین آن است.

## چرا حالت پیش‌فرض اتلاف است

هر فراخوانی `useSeoMeta` یک شیء تخت را به entryهای head تبدیل می‌کند. روی سرور این اجتناب‌ناپذیر است، چون اصل کار همین است. در مرورگر، برای تگی که نمی‌تواند تغییر کند، برای مقداری entry ثبت می‌کنید که از قبل در DOM هست. هزینه هر فراخوانی کوچک است، ولی در layoutها، کامپوننت‌ها و صفحه‌هایی که هرکدام تگ خودشان را اعلام می‌کنند جمع می‌شود و در مسیر پرتکرار ناوبری قرار می‌گیرد.

مزیت دوم guard این است که قصد را صریح می‌کند: خواننده می‌بیند کدام تگ‌ها قرار است در زمان رندر ثابت شوند و کدام به state واکنش نشان می‌دهند.

## getter، ref و `titleTemplate`

[راهنمای SEO و meta](https://nuxt.com/docs/4.x/getting-started/seo-meta) می‌گوید reactivity روی همه propertyها کار می‌کند: ref، computed، getter یا شیء reactive. در `useHead`، تابعی که کل شیء را برگرداند کل آن را reactive می‌کند، چنان‌که [مرجع `useHead`](https://nuxt.com/docs/4.x/api/composables/use-head) توضیح می‌دهد.

اگر پسوند مشترکی بین صفحه‌ها دارید، `titleTemplate` را یک‌بار تنظیم کنید. راهنما دو فرم دارد:

```ts
// String: %s is replaced with the page title
useHead({ titleTemplate: "%s - Site Title" });

// Function: receives the title chunk, full control
useHead({
    titleTemplate: (chunk) => (chunk ? `${chunk} - Site Title` : "Site Title"),
});
```

طبق راهنما، فرم تابعی را نمی‌شود در `nuxt.config` گذاشت، پس آن را در `app.vue` بگذارید تا برای همه صفحه‌ها اعمال شود. `templateParams` هم برای placeholderهای اضافه بر `%s` مستند شده است:

```ts
useHead({
    titleTemplate: (chunk) => (chunk ? `${chunk} %separator %siteName` : "%siteName"),
    templateParams: { siteName: "Site Title", separator: "-" },
});
```

با ترکیب این با guard، صفحه‌ها فقط یک تکه عنوان می‌دهند و بقیه موارد ایستا از پاس سرور می‌آید.

## جای مقدارهای ایستا

هر مقدار ایستا composable لازم ندارد. راهنما می‌گوید `app.head` در `nuxt.config` برای پیش‌فرض‌های ایستا و سراسری مثل عنوان جایگزین، `lang` و favicon است و داده reactive نمی‌پذیرد. مقدارهای `definePageMeta` هم در زمان build استخراج می‌شوند و پویا نیستند. فهرست هشدارهای راهنما صریح است: برای هر چیز پویا از `useHead` استفاده کنید.

یک تقسیم‌بندی معقول:

- ثابت‌های سراسری سایت: `app.head`.
- تگ‌های ایستای هر صفحه: `useSeoMeta` داخل `if (import.meta.server)`.
- تگ‌های وابسته به state: `useSeoMeta` یا `useHead` با getter.
- داده‌های واردشده توسط کاربر یا نامطمئن: `useHeadSafe`، که مرجع `useHead` دقیقاً برای همین مورد به آن ارجاع می‌دهد.

## مصالحه‌ها و هشدارها

**مرورگر هرگز تگ‌های guard‌شده را نمی‌بیند.** این استنباط خودم از طرز کار guard است و در مستندات نیامده: `import.meta.server` در مرورگر false است، پس در ناوبری سمت کلاینت به آن صفحه فراخوانی guard‌شده اجرا نمی‌شود. هر چیزی که بعد از ناوبری head زنده را می‌خواند، مثل اسکریپت تحلیلی سمت کلاینت که متاتگ‌ها را بررسی می‌کند، این مقدارها را نمی‌بیند. خزنده‌ها و ربات‌های پیش‌نمایش لینک HTML سرور را می‌گیرند و تأثیری نمی‌پذیرند.

**عنوان را reactive نگه دارید.** عنوان تگی است که کاربران واقعاً تغییرش را در تب و تاریخچه می‌بینند؛ پس آن را (و `ogTitle` را اگر می‌خواهید هم‌راستا باشند) بیرون guard بگذارید. مثال خود مستندات هم همین کار را می‌کند.

**ناوبری سخت همیشه تگ‌ها را دارد.** guard فقط برای گذارهای سمت کلاینت مهم است. اگر سایت شما بیشتر از نتایج جستجو باز می‌شود، بارگذاری اول رندر سرور است و همه چیز حاضر است.

**قبل از مرتب‌کردن همه‌چیز اندازه بگیرید.** صرفه‌جویی هر فراخوانی کوچک است. این یک اصلاح نظافتی است که وقتی به هر حال به متادیتا دست می‌زنید معنا دارد، نه برد عملکردی که بتوان قولش را داد. من آن را benchmark نکرده‌ام و مستندات هم عددی نمی‌دهند.

**یک ناهمخوانی در مستندات.** صفحه `useHead` می‌گوید composable مقداری برنمی‌گرداند، ولی type signature خودش یک `ActiveHeadEntry` با `patch()` و `dispose()` برمی‌گرداند. پیش از تکیه بر هر کدام، نسخه نصب‌شده Unhead را بررسی کنید.

## کجا الگوی اولیه همچنان درست است

اگر صفحه‌ای کاملاً سمت کلاینت قابل دسترسی و به‌روزرسانی است، یا ابزاری دارید که متاتگ‌ها را از DOM زنده می‌خواند، فراخوانی بدون guard را نگه دارید. همین برای تگ‌های وابسته به پارامتر مسیر یا داده fetch‌شده هم صادق است: آن‌ها getter می‌خواهند، نه guard فقط‌سرور. و اگر صفحه‌ای فقط دو تگ ایستا دارد، guard فقط نویز است.

## منابع

- https://nuxt.com/docs/4.x/getting-started/seo-meta
- https://nuxt.com/docs/4.x/api/composables/use-seo-meta
- https://nuxt.com/docs/4.x/api/composables/use-head
- https://github.com/vuejs/core/releases
- https://nuxt.com/blog
- https://nextjs.org/blog
