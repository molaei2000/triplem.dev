---
title: "نکته حرفه‌ای Next.js: با @next/third-parties فقط GTM یا GA را بارگذاری کنید، نه هر دو"
description: "استفاده از @next/third-parties/google در Next.js برای به تعویق انداختن GTM یا GA4 تا پس از hydration، جلوگیری از تگ‌ها و pageviewهای تکراری، و تنظیم nonce یا تگ‌گذاری سمت سرور."
date: 2026-12-12
cover: /images/blog/2026-12-12-nextjs-third-parties-google-tags.svg
tags: [next.js, pro-tip, performance]
draft: false
---

اسکریپت‌های آنالیتیکس و embedهای شخص ثالث، زمانی که مستقیماً به پوسته اصلی سند (document shell) اضافه می‌شوند، معمولاً با فرایند hydration اپلیکیشن رقابت می‌کنند. Next.js پکیج `@next/third-parties/google` را ارائه می‌دهد تا بارگذاری Google Tag Manager و Google Analytics را تا پس از اتمام hydration به تعویق بیندازد و embedهای Google Maps را به‌صورت پیش‌فرض به‌شکل lazy-load بارگذاری کند. با وجود استفاده از این رپرها (wrappers)، تیم‌ها همچنان به‌طور مکرر اسکریپت‌های اضافه، pageviewهای تکراری در App Router، یا embedهای lazy-load شده در بخش above the fold را روانه پروداکشن می‌کنند.

پیش از به‌کارگیری این پکیج، به وضعیت انتشار آن در [راهنمای کتابخانه‌های شخص ثالث Next.js](https://nextjs.org/docs/app/guides/third-party-libraries) دقت کنید: `@next/third-parties` همچنان به‌عنوان **experimental** علامت‌گذاری شده و در حال توسعه فعال است، و مستندات توصیه می‌کند که `@next/third-parties@latest` را در کنار `next@latest` نصب کنید.

## اشتباه رایج: mount کردن هم‌زمان GTM و GA، یا شمارش مضاعف ناوبری‌ها

یک پیکربندی رایج در App Router، قرار دادن `<GoogleTagManager />` و `<GoogleAnalytics />` در کنار هم در root layout است تا تیم مارکتینگ بتواند تگ‌ها را در GTM مدیریت کند و مهندسان محصول مستقیماً `sendGAEvent` را فراخوانی کنند.

```tsx filename="app/layout.tsx"
import {
  GoogleAnalytics,
  GoogleTagManager,
} from '@next/third-parties/google'

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <GoogleTagManager gtmId="GTM-XYZ" />
      <body>{children}</body>
      <GoogleAnalytics gaId="G-XYZ" />
    </html>
  )
}
```

[راهنمای رسمی](https://nextjs.org/docs/app/guides/third-party-libraries) صراحتاً نسبت به این جداسازی هشدار می‌دهد: اگر Google Tag Manager از قبل در اپلیکیشن شما وجود دارد، به‌جای رندر کردن `<GoogleAnalytics />` به‌عنوان یک کامپوننت مجزا، Google Analytics را داخل خود GTM پیکربندی کنید. mount کردن هر دو کامپوننت باعث می‌شود پس از hydration، هم `gtm.js` و هم `gtag.js` دانلود و اجرا شوند؛ این کار پیکربندی را بین دو کانتینر پخش کرده و بار پردازشی اسکریپت‌های شخص ثالث روی main thread را چند برابر می‌کند.

دومین اشتباه متداول هنگام تغییر مسیرها در سمت کلاینت (client-side route transitions) رخ می‌دهد. `GoogleAnalytics` برای ثبت خودکار pageviewها هنگام تغییر وضعیت browser history در ناوبری‌های Next.js، به قابلیت Enhanced Measurement در Google Analytics 4 (بخش «Page changes based on browser history events») متکی است. اگر علاوه‌بر این، فراخوانی‌های دستی pageview را هم از طریق `sendGAEvent` متصل کنید، هر soft navigation دو بار ثبت می‌شود؛ مگر اینکه اندازه‌گیری پیش‌فرض pageview را در تنظیمات پنل ادمین GA غیرفعال کرده باشید.

در نهایت، هر دو تابع `sendGTMEvent` و `sendGAEvent` رویدادها را به `dataLayer` پوش می‌کنند. فراخوانی هر یک از این توابع کمکی درون یک Client Component بدون اینکه کامپوننت متناظر `<GoogleTagManager />` یا `<GoogleAnalytics />` در یک layout والد، صفحه، کامپوننت یا همان فایل mount شده باشد، باعث می‌شود کانتینر مقداردهی اولیه (initialize) نشود.

## الگوی صحیح: یک کانتینر در ریشه، و توابع کمکی رویداد در Client Component

تنها یک کانتینر گوگل در root layout (که یک Server Component است) نگه دارید؛ یا `<GoogleTagManager />` زمانی که مدیریت تگ‌ها بر عهده GTM است، و یا `<GoogleAnalytics />` وقتی فقط به GA4 نیاز دارید. تریگرهای رویداد (event triggers) را در کامپوننت‌های برگ کوچک با دایرکتیو `'use client'` قرار دهید.

```tsx filename="app/layout.tsx"
import { GoogleTagManager } from '@next/third-parties/google'

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <GoogleTagManager gtmId="GTM-XYZ" />
      <body>{children}</body>
    </html>
  )
}
```

با mount شدن کانتینر در `app/layout.tsx`، هر Client Component در درخت کامپوننت‌ها می‌تواند با استفاده از `sendGTMEvent` رویدادها را به `dataLayer` ارسال کند:

```tsx filename="app/components/event-button.tsx"
'use client'

import { sendGTMEvent } from '@next/third-parties/google'

export function EventButton() {
  return (
    <button
      onClick={() => sendGTMEvent({ event: 'buttonClicked', value: 'xyz' })}
    >
      Send Event
    </button>
  )
}
```

اگر اپلیکیشن شما از GTM استفاده نمی‌کند، `<GoogleAnalytics />` را در root layout جایگزین کنید و در عوض از `sendGAEvent('event', 'buttonClicked', { value: 'xyz' })` در Client Componentها بهره ببرید. برای سایت‌هایی که به‌جای ردیابی سراسری تنها به ردیابی در یک مسیر خاص نیاز دارند، هر یک از کامپوننت‌های `<GoogleTagManager />` یا `<GoogleAnalytics />` را می‌توان به‌جای root layout، داخل یک `app/page.js` مشخص (یا `pages/index.js` و `pages/_app.js` در Pages Router) رندر کرد.

## گزینه‌های محیط پروداکشن: تگ‌گذاری سمت سرور، CSP nonce و embedها

هر دو کامپوننت تگ، propهایی را متناسب با محدودیت‌های محیط پروداکشن ارائه می‌دهند، بدون اینکه نیازی به استفاده از تگ‌های خام `<script>` داشته باشید:

- **تگ‌گذاری سمت سرور و tag gatewayها (`GoogleTagManager`)**: پراپ `gtmScriptUrl` را پاس دهید تا `gtm.js` به‌جای آدرس پیش‌فرض `https://www.googletagmanager.com/gtm.js` از سرور تگ‌گذاری اختصاصی خودتان سرو شود. هنگام استفاده از Google tag gateway برای تبلیغ‌کنندگان همراه با `gtmScriptUrl`، می‌توان `gtmId` را حذف کرد. پیش‌نمایش محیط‌ها از طریق `auth` (`gtm_auth`) و `preview` (`gtm_preview`) پشتیبانی می‌شود و می‌توانید آبجکت اولیه یا نام سراسری کانتینر را با `dataLayer` و `dataLayerName` سفارشی‌سازی کنید.
- **سیاست‌های سخت‌گیرانه CSP و دیباگ کردن (`GoogleAnalytics`)**: پراپ `nonce` را پاس دهید تا تزریق `gtag.js` با Content Security Policy شما منطبق باشد، هنگام بررسی رویدادها `debugMode` را تنظیم کنید، یا اگر `dataLayer` با یکپارچه‌سازی دیگری تداخل دارد، `dataLayerName` را بازنویسی (override) کنید.

هنگام embed کردن نقشه با `GoogleMapsEmbed`، به جایگاه آن در viewport توجه کنید:

```tsx filename="app/page.tsx"
import { GoogleMapsEmbed } from '@next/third-parties/google'

export default function Page() {
  return (
    <GoogleMapsEmbed
      apiKey="XYZ"
      height={200}
      width="100%"
      mode="place"
      q="Brooklyn+Bridge,New+York,NY"
      loading="eager"
    />
  )
}
```

به‌طور پیش‌فرض، `GoogleMapsEmbed` ویژگی `loading` مربوط به iframe را روی حالت lazy قرار می‌دهد، زیرا embedها معمولاً در بخش below the fold قرار دارند. اگر نقشه بلافاصله در viewport اولیه رندر می‌شود، `loading` را به‌صراحت بازنویسی کنید تا مرورگر بارگذاری یک فریمِ above the fold را به تأخیر نیندازد.

## بده‌بستان‌ها و زمان مناسب برای استفاده از رویکرد جایگزین

به تعویق انداختن اسکریپت‌ها تا پس از hydration از رندر اولیه و تعامل‌پذیری (interactivity) صفحه محافظت می‌کند؛ این همان دلیل اصلی ترجیح `@next/third-parties/google` به اسکریپت‌های درون‌خطی (inline) داخل تگ head است. با این حال، این ترتیب اجرا دو بده‌بستان (trade-off) عملی به همراه دارد:

1. **بازه پیش از hydration**: از آنجا که اسکریپت‌های زیربنایی GTM یا GA پس از وقوع hydration واکشی می‌شوند، تگ‌ها پیش از تکمیل hydration اجرا نخواهند شد. اگر سیستم ردیابی شما به ثبت فوری رویدادها در بازه پیش از hydration وابسته است یا به اجرای هم‌زمان (synchronous) در head نیاز دارد، حتماً رفتار صف `dataLayer` خود را تحت شرایط شبکه کند بررسی کنید.
2. **تغییرات مداوم پکیج آزمایشی**: از آنجا که `@next/third-parties` همچنان آزمایشی است و نسخه `@latest` را همگام با `next@latest` دنبال می‌کند، به‌جای تکیه بر تضمین‌های پایدار SemVer، هنگام ارتقا همان دقت و حساسیت تست‌های CI مربوط به ویژگی‌های canary را اعمال کنید.

الگوهای جایگزین همچنان کاربردهای مشخص خود را دارند. زمانی که به سربار کانتینر GTM نیازی ندارید، `<GoogleAnalytics />` را مستقیماً رندر کنید. همچنین تنها زمانی رویدادهای pageview را به‌صورت دستی از طریق `sendGAEvent` ارسال کنید که ردیابی خودکار pageview مبتنی بر تاریخچه مرورگر را در Enhanced Measurement مربوط به GA4 عمداً غیرفعال کرده باشید—برای مثال، وقتی در مسیرهای داینامیک App Router به فیلتر کردن سفارشی pageviewها بدون شمارش مضاعف انتقال‌ها نیاز دارید.

## منابع

- [مستندات Next.js: نحوه بهینه‌سازی کتابخانه‌های شخص ثالث](https://nextjs.org/docs/app/guides/third-party-libraries)
