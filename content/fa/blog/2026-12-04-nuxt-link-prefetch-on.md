---
title: "نکته حرفه‌ای Nuxt: NuxtLink به‌طور پیش‌فرض با دیده‌شدن prefetch می‌کند، پس برای فهرست‌های بلند از prefetchOn با interaction استفاده کنید"
description: "NuxtLink هر لینکی را که وارد viewport شود prefetch می‌کند. با prefetchOn، noPrefetch و experimental.defaults.nuxtLink درخواست‌های حدسی صفحه‌های پرلینک را کم کنید."
date: 2026-12-04
cover: /images/blog/2026-12-04-nuxt-link-prefetch-on.svg
tags: [nuxt, pro-tip, performance]
draft: false
---

در ۷۲ ساعت گذشته چیز پایدار و قابل‌توجهی منتشر نشده است. جدیدترین build ویو هنوز یک کاندید انتشار 3.6 است، جدیدترین انتشار پایدار ویو یک patch است و انتشار امنیتی دسامبر Node فعلاً فقط پیش‌اعلامیه است، بدون نسخه‌های اصلاح‌شده یا جزئیات CVE. هیچ‌کدام هنوز ارزش مقاله ندارد، پس پست امروز یک نکته حرفه‌ای درباره پیش‌فرضی است که بیشتر اپ‌های Nuxt هرگز سراغش نمی‌روند: `NuxtLink` چه زمانی prefetch می‌کند.

## اشتباه رایج

فهرست بلندی از لینک‌ها رندر می‌کنید: ایندکس وبلاگ، سایدبار مستندات، نقشه سایت در فوتر یا شبکه محصولات. هر `<NuxtLink>` به‌محض ورود به viewport prefetch می‌شود، چون پیش‌فرض همین است. [مستندات NuxtLink](https://nuxt.com/docs/4.x/api/components/nuxt-link) می‌گویند `prefetch` پیش‌فرضاً `true` و `prefetchOn` پیش‌فرضاً `'visibility'` است که از Intersection Observer API استفاده می‌کند. چیزی که prefetch می‌شود middleware، layout و، با payload extraction، payload مسیر مقصد است.

```vue
<template>
    <ul>
        <!-- Every row that scrolls into view starts a prefetch -->
        <li v-for="post in posts" :key="post.path">
            <NuxtLink :to="post.path">{{ post.title }}</NuxtLink>
        </li>
    </ul>
</template>
```

روی یک نوار ناوبری کوتاه این رفتار خوب است و حتی مطلوب. اما روی فهرستی با ۵۰ یا ۲۰۰ لینک که بازدیدکننده از کنارشان رد می‌شود، پهنای باند و زمان بیکاری مرورگر را خرج مقصدهایی می‌کنید که هرگز باز نمی‌شوند. چیزی خراب نمی‌شود و به همین دلیل دیده نمی‌شود: هزینه‌اش به‌شکل درخواست‌های اضافه در پنل Network و مصرف بسته اینترنت موبایل ظاهر می‌شود، نه خطا.

## الگوی بهتر

`prefetchOn` مقادیر `'visibility'`، `'interaction'` یا شکل شیء را می‌پذیرد. با `'interaction'` کامپوننت به `pointerenter` و `focus` گوش می‌دهد، یعنی prefetch وقتی شروع می‌شود که کاربر روی لینک hover کند یا با Tab به آن برسد، نه وقتی که فقط از کنارش اسکرول شده است.

```vue
<template>
    <ul>
        <li v-for="post in posts" :key="post.path">
            <NuxtLink :to="post.path" prefetch-on="interaction">
                {{ post.title }}
            </NuxtLink>
        </li>
    </ul>
</template>
```

مستندات شکل شیء `{ interaction: true, visibility: true }` را هم توضیح می‌دهند و صریحاً توصیه می‌کنند هر دو trigger را با هم فعال نکنید، چون ممکن است prefetch تکراری رخ دهد. برای هر لینک یکی را انتخاب کنید.

برای کنار گذاشتن کامل یک لینک از prefetch، از `no-prefetch` یا `:prefetch="false"` استفاده کنید:

```vue
<NuxtLink to="/archive/2014" no-prefetch>2014 archive</NuxtLink>
```

`prefetchOn` از Nuxt 3.13.0 در دسترس است، پس روی هر اپ Nuxt 4 فعلی امن است.

## سیاست را یک‌جا تعیین کنید

تکرار prop روی تک‌تک لینک‌ها راهی است برای فراموش شدنش. مستندات یک پیش‌فرض سراسری زیر `experimental.defaults.nuxtLink` نشان می‌دهند. پیش‌فرض‌های مستند عبارت‌اند از `prefetch: true`، `prefetchOn: { visibility: true }` و `prefetchedClass` تعریف‌نشده:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
    experimental: {
        defaults: {
            nuxtLink: {
                prefetchOn: { interaction: true },
            },
        },
    },
});
```

پیشنهاد نمی‌کنم این را بی‌فکر کپی کنید. prefetch مبتنی بر hover دیرتر از prefetch مبتنی بر visibility شروع می‌شود، پس روی مسیرهایی که visibility برنده بود، ممکن است کلیک زودتر از آماده شدن payload برسد. تقسیم بهتر این است که visibility را برای چند لینک با احتمال کلیک بالا نگه دارید (ناوبری اصلی، قدم بدیهی بعدی در یک جریان) و فهرست‌های انبوه را به interaction ببرید.

این تقسیم را بدون دست زدن به `nuxt.config.ts` هم می‌توان رمزگذاری کرد. مستندات `defineNuxtLink` را توصیف می‌کنند که کامپوننتی با پیش‌فرض‌های prefetch مخصوص خودش از فایلی زیر `app/components/` می‌سازد:

```ts
// app/components/ListLink.ts
export default defineNuxtLink({
    componentName: "ListLink",
    prefetchOn: "interaction",
});
```

حالا `<ListLink to="/blog/x">` همان لینکِ صریحِ «هنگام اسکرول prefetch نکن» است و `<NuxtLink>` پیش‌فرض فریم‌ورک را نگه می‌دارد. نام کامپوننت سیاست را به بازبین کد می‌گوید؛ یک prop تکی روی یکی از پنجاه لینک این کار را نمی‌کند.

## لینک‌های custom به slot نیاز دارند

اگر با prop `custom` یک anchor دلخواه رندر کنید، `prefetch`، `prefetchOn` و `prefetchedClass` خودکار handler نصب نمی‌کنند. slot دو چیز `prefetch` و `shouldPrefetch` را در اختیار شما می‌گذارد و triggerها را خودتان سیم‌کشی می‌کنید:

```vue
<NuxtLink v-slot="{ href, navigate, prefetch, shouldPrefetch }" to="/about" custom>
    <a
        :href="href"
        @click="navigate"
        @pointerenter="shouldPrefetch('interaction') && prefetch()"
        @focus="shouldPrefetch('interaction') && prefetch()"
    >
        About
    </a>
</NuxtLink>
```

این یک شکست بی‌صدا است: یک anchor از design system را در `custom` بپیچید، `prefetch-on="interaction"` بگذارید و هیچ prefetch‌ای رخ نمی‌دهد، چون هیچ handler‌ای `prefetch()` را صدا نمی‌زند. بعد از تبدیل یک لینک، پنل Network را بررسی کنید.

## گزینه‌های مرتبط که باید بشناسید

- `prefetchedClass` به لینک‌هایی که prefetch شده‌اند یک کلاس اضافه می‌کند. بیشتر برای راستی‌آزمایی رفتار مفید است: در توسعه برایش outline بگذارید تا ببینید کدام لینک‌ها فعال شده‌اند.
- `experimental.prefetchPreloadTags` به‌طور پیش‌فرض خاموش است. وقتی روشن شود، hintهای `<link rel="preload">` مقصدِ prefetch‌شده را به سند فعلی منتقل می‌کند و آن‌ها را به `rel="prefetch"` تنزل می‌دهد، به‌جز hintهای `as="image"` که `preload` می‌مانند. قبل از انتشار آزمایشش کنید: چیزی را که صفحه فعلی از مرورگر می‌خواهد تغییر می‌دهد.
- `experimental.crossOriginPrefetch: true` با Speculation Rules API فعال‌سازی prefetch بین‌مبدأ را ممکن می‌کند. مستندات پیش‌فرضش را ذکر نمی‌کنند و روی origin‌های دیگر اثر دارد، پس آن را تصمیمی آگاهانه بدانید، نه یک دکمه تنظیم.

## ملاحظات و جایی که پیش‌فرض درست است

پیش‌فرض وجود دارد چون ناوبری را فوری حس می‌کند. Nuxt این کار را فقط وقتی انجام می‌دهد که مرورگر بیکار است و در حالت آفلاین یا اتصال 2g از آن صرف‌نظر می‌کند، پس هزینه از قبل محدود است. prefetch مبتنی بر visibility را نگه دارید وقتی:

- صفحه چند لینک بیشتر ندارد و بیشتر بازدیدکننده‌ها یکی از آن‌ها را دنبال می‌کنند؛
- payload مقصد کوچک است یا از قبل کش شده؛
- سرعت ادراک‌شده ناوبری برایتان از تعداد درخواست‌ها مهم‌تر است.

وقتی صفحه لینک‌های زیادی با نرخ کلیک پایین برای هرکدام دارد، وقتی اندازه می‌گیرید درخواست‌های حدسی با چیزی که برایتان مهم است رقابت می‌کنند، یا وقتی کاربران اغلب روی اتصال حجمی‌اند، به interaction بروید. برای مقصدهای سنگین، شخصی‌سازی‌شده یا کم‌بازدید با `no-prefetch` غیرفعال کنید.

دو هشدار. اول، این قضاوتی درباره ترافیک شماست، نه برد همگانی: درخواست‌های prefetch را با نرخ کلیک قبل و بعد از تغییر بسنجید، هم در پنل Network و هم در تحلیل‌های خودتان. دوم، مستندات اشاره می‌کنند که گزینه‌های `experimental.defaults` ممکن است بعداً جابه‌جا شوند، مثلاً به `app.config` یا دایرکتوری `app/`، پس سیاست را یک‌جا نگه دارید و هنگام ارتقا دوباره بررسی‌اش کنید.

## منابع

- [مستندات کامپوننت NuxtLink](https://nuxt.com/docs/4.x/api/components/nuxt-link)
- [راهنمای قابلیت‌های آزمایشی Nuxt](https://nuxt.com/docs/4.x/guide/going-further/experimental-features)
- [انتشار امنیتی دسامبر ۲۰۲۶ Node.js (پیش‌اعلامیه)](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)
- [انتشارهای GitHub هسته Vue](https://github.com/vuejs/core/releases)
