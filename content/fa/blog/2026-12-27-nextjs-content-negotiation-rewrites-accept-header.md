---
title: "نکته حرفه‌ای Next.js: ارائه فایل Markdown به ایجنت‌های هوش مصنوعی از طریق هدرهای Accept"
description: "نحوه استفاده از قابلیت Rewrite و Route Handler در Next.js با قابلیت تطبیق هدر Accept برای ارائه نسخه‌های Markdown و HTML از یک آدرس URL واحد را بیاموزید."
date: 2026-12-27
cover: /images/blog/2026-12-27-nextjs-content-negotiation-rewrites-accept-header.svg
tags: [next.js, pro-tip, routing, caching]
draft: false
---

برنامه‌های وب مدرن به طور فزاینده‌ای نیاز دارند تا بسته به کلاینت درخواست‌کننده، بازنمایی‌های متفاوتی از یک محتوای واحد را ارائه دهند. برای مثال، یک وب‌سایت مستندات ممکن است نیاز داشته باشد رابط‌های HTML غنی را به کاربران انسانی که از طریق مرورگر وب در سایت ناوبری می‌کنند تحویل دهد، در حالی که هم‌زمان فایل‌های Markdown خام و تمیز را به ایجنت‌های هوش مصنوعی، اسکرپرهای LLM یا مصرف‌کنندگان برنامه‌نویسی‌شده‌ای که دقیقاً همان مسیرهای URL را هدف قرار داده‌اند، ارائه می‌دهد.

استفاده از ساختارهای URL جداگانه مانند `/docs/slug` برای انسان‌ها و `/api/markdown/slug` برای ایجنت‌ها، اصطکاک معماری ایجاد می‌کند، ارزش سئو (SEO) شما را تقسیم می‌کند و شما را مجبور می‌کند منطق مسیریابی دوگانه را نگهداری کنید. فریم‌ورک Next.js با ترکیب قابلیت Rewrite در سطح تنظیمات با تطبیق هدر و Route Handlerهای استاندارد، از مذاکره محتوا (Content Negotiation) به صورت پیش‌فرض پشتیبانی می‌کند.

## مسئله

یک ضدالگوی رایج، ساخت اندپوینت‌های (Endpoints) مجزا برای فرمت‌های محتوای جایگزین یا عدم احتساب تفکیک کش (Cache Partitioning) زمانی است که چندین فرمت پاسخ‌دهی در یک مسیر مشترک اشتراک دارند. اگر انواع محتوای متفاوتی را از دقیقاً همان URL بر اساس هدرهای درخواست بدون اطلاع دادن به CDNها یا پروکسی‌های بالادستی برگردانید، کش‌های مشترک به ناچار یک سند Markdown خام را به مرورگر وب تحویل خواهند داد - یا بالعکس، یک سند HTML را به یک ایجنت هوش مصنوعی که انتظار ساختار متنی دارد، ارائه می‌کنند.

علاوه بر این، توسعه‌دهندگان اغلب مذاکرات پیچیده‌ای را در داخل کامپوننت‌های UI یا Server Componentها امتحان می‌کنند و منطق رندرینگ را با بازرسی هدرهای درخواست شلوغ می‌کنند که به طور کلی بهینه‌سازی رندرینگ استاتیک را دور می‌زند.

## الگوی بهبودیافته

برای پیاده‌سازی تمیز مذاکره محتوا در Next.js، از قابلیت Rewrite در فایل `next.config.js` به همراه فیلترهای `has` که با هدر `Accept` مطابقت دارند، استفاده کنید. این کار درخواست‌هایی را که شامل `text/markdown` هستند به یک Route Handler اختصاصی هدایت می‌کند در حالی که درخواست‌های استاندارد مرورگر را دست‌نخورده باقی می‌گذارد.

ابتدا، تنظیمات Rewrite خود را در فایل `next.config.js` پیکربندی کنید تا درخواست‌های منطبق بر الگوی مسیر هدف را زمانی که هدر `Accept` کلاینت شامل `text/markdown` است، رهگیری کنند:

```js [next.config.js]
module.exports = {
  async rewrites() {
    return [
      {
        source: '/docs/:slug*',
        destination: '/docs/md/:slug*',
        has: [
          {
            type: 'header',
            key: 'accept',
            value: '(.*)text/markdown(.*)',
          },
        ],
      },
    ]
  },
}
```

سپس، Route Handler مربوطه را برای پردازش پارامتر مسیر پویا، دریافت منبع Markdown زیرساختی، و بازگرداندن آن با هدرهای صریح نوع محتوا و تغییرات کش پیاده‌سازی کنید:

```ts [app/docs/md/[...slug]/route.ts]
import { getDocsMd, generateDocsStaticParams } from '@/lib/docs'

export async function generateStaticParams() {
  return generateDocsStaticParams()
}

export async function GET(_: Request, ctx: RouteContext<'/docs/md/[...slug]'>) {
  const { slug } = await ctx.params
  const mdDoc = await getDocsMd({ slug })

  if (mdDoc == null) {
    return new Response(null, { status: 404 })
  }

  return new Response(mdDoc, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      Vary: 'Accept',
    },
  })
}
```

## مزایا و معایب و نکات عملیاتی

در حالی که این الگو URLهای شما را یکپارچه و تمیز نگه می‌دارد، باید چندین مصالحه (Trade-off) معماری را در نظر بگیرید:

- **تفکیک کلید کش (Cache Key Partitioning)**: گنجاندن هدر `Vary: Accept` الزامی است. این هدر به گره‌های CDN پایین‌دستی و کش‌های مرورگر دستور می‌دهد که بدنه پاسخ بسته به مقدار هدر `Accept` ورودی متفاوت است. بدون این هدر، کش‌های مشترک پاسخ‌ها را بین مرورگرها و کراولرهای هوش مصنوعی آلوده خواهند کرد.
- **پیش‌رندرینگ استاتیک (Static Prerendering)**: با پیاده‌سازی `generateStaticParams` در داخل Route Handler خود، Next.js می‌تواند هم نسخه‌های HTML و هم Markdown را در زمان بیلد پیش‌رندر کند و زمان پاسخگویی به اولین بایت (TTFB) را بدون اجرای منطق سرور در هر درخواست تضمین کند.
- **قابلیت دسترسی مستقیم به Route**: مسیر مقصد (`/docs/md/...`) مستقیماً قابل دسترسی باقی می‌ماند مگر اینکه به طور صریح محدود شود. اگر نیاز دارید تضمین کنید که پاسخ‌های Markdown منحصراً از طریق مذاکره هدر ارائه می‌شوند و نه ناوبری مستقیم URL، باید با استفاده از قراردادهای `proxy` در Next.js، درخواست‌ها را رهگیری کنید تا بازدیدهای مستقیم غیرمجاز مسدود شوند.

شما می‌توانید پیکربندی خود را فورا از طریق ترمینال با استفاده از `curl` بررسی کنید:

```bash
# درخواست بازنمایی Markdown
curl -H "Accept: text/markdown" https://example.com/docs/getting-started

# درخواست صفحه استاندارد HTML
curl https://example.com/docs/getting-started
```

## منابع
- [مستندات Backend for Frontend در Next.js](https://nextjs.org/docs/app/guides/backend-for-frontend)
