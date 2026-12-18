---
title: "Capture and Report Server Errors Gracefully with Next.js onRequestError"
description: "Learn how to use Next.js instrumentation and onRequestError to catch and report server-side rendering errors, route failures, and Server Actions."
date: 2026-12-18
cover: /images/blog/2026-12-18-nextjs-instrumentation-on-request-error.svg
tags: [next.js, pro-tip, error-handling, security, performance]
draft: false
---

در برنامه‌های سازمانی در سطح پروداکشن، اتکا به Error Boundaryهای استاندارد سمت کاربر برای عیب‌یابی خطاهایی که از Server Componentها، Route Handlerها یا Server Actions سرچشمه می‌گیرند، کافی نیست. وقتی رندرینگ در سمت سرور با شکست مواجه می‌شود، خطای خام یا متداده‌های ساختاری آن باید به طور قابل‌اعتمادی دریافت شده و به یک ارائه‌دهنده سرویس پایش (Observability) ارسال گردد. فریم‌ورک Next.js از قرارداد فایل `instrumentation.js` در کنار تابع صادراتی `onRequestError` استفاده می‌کند تا امکان رهگیری این خطاها را به شکلی تمیز در مرزهای اپلیکیشن فراهم کند.

### مشکل استفاده از Error Boundaryهای خطای سرور بدون مدیریت متمرکز

مهندسان اغلب تلاش می‌کنند خطاهای سمت سرور را به صورت محلی درون Layoutهای منفرد یا مرز صفحات مدیریت کنند. با این حال، خطاهای رندرینگ React Server Componentها، استثناهای ناهمگام Route Handlerها و شکست‌های Server Action در کانتکست‌های اجرایی متفاوتی رخ می‌دهند. اگر سعی کنید خطاها را به صورت پویا و بدون کانتکست ساختاریافته در دل کامپوننت‌های تو در تو‌ی React گزارش کنید، متداده‌های حیاتی مانند نوع روتر، مسیر روت (route path)، نوع روت (`render`، `route`، `action` یا `proxy`) و اینکه آیا درخواست بخشی از چرخه بازاعتبارسنجی (revalidation) آنی یا منسوخ بوده است را از دست خواهید داد.

علاوه بر این، هنگامی که در طول رندرینگ Server Componentها خطایی رخ می‌دهد، React ممکن است نمونه اولیه خطا را پردازش و کپسوله‌سازی (Wrap) کند؛ این امر استخراج نوع خطا را بدون بررسی ویژگی‌های ساختاری مانند `digest` دشوار می‌سازد.

### الگوی بهبودیافته

برای ثبت و ارسال یکپارچه تمام خطاهای سرور، یک فایل `instrumentation.ts` در ریشه اپلیکیشن خود (یا داخل پوشه `src` اگر پروژه‌تان با آن پیکربندی شده است) قرار دهید. با صادر کردن تابع `onRequestError`، به خطای خام، جزئیات خواندنی درخواست (`path`، `method`، `headers`) و یک شیء کانتکست اجرایی دسترسی پیدا می‌کنید.

اطمینان حاصل کنید که پیش از ارسال Payload به سرویس ردیابی خطا، نوع خطا را به درستی محدود (Narrow) کرده و هرگونه React error digest را استخراج کنید. اگر تسک‌های ناهمگام را درون `onRequestError` اجرا می‌کنید، باید حتماً منتظر اتمام آن‌ها (Await) بمانید تا مطمئن شوید ران‌تایم سرور در هنگام قطع ناگهانی فرآیندها یا بسته‌شدن استریم‌ها، Payload گزارش‌دهی شما را رها نمی‌کند.

```ts filename="instrumentation.ts"
import { type Instrumentation } from 'next'

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context
) => {
  const message = err instanceof Error ? err.message : String(err)
  const digest =
    typeof err === 'object' && err !== null && 'digest' in err
      ? String(err.digest)
      : undefined

  await fetch('https://observability.internal/api/report-error', {
    method: 'POST',
    body: JSON.stringify({
      message,
      digest,
      request: {
        path: request.path,
        method: request.method,
      },
      context: {
        routerKind: context.routerKind,
        routePath: context.routePath,
        routeType: context.routeType,
        renderSource: context.renderSource,
        revalidateReason: context.revalidateReason,
      },
    }),
    headers: {
      'Content-Type': 'application/json',
    },
  })
}
```

### مدیریت محیط‌های چند ران‌تایمی (Multi-Runtime Environments)

از آنجا که برنامه‌های Next.js اغلب هر دو ران‌تایم Node.js و Edge را هدف قرار می‌دهند، فایل‌های ابزار دقیق سراسری (Global instrumentation) گاهی اوقات باید بسته به محل اجرا، منطق خود را منشعب (Branch) کنند. شما می‌توانید `process.env.NEXT_RUNTIME` را درون هندلرهای ثبت و خطا بخوانید تا پیاده‌سازی‌های گزارش‌دهی مختص هر ران‌تایم را بارگذاری کنید:

```js filename="instrumentation.js"
export function register() {
  if (process.env.NEXT_RUNTIME === 'edge') {
    return require('./register.edge')
  } else {
    return require('./register.node')
  }
}

export function onRequestError(error, request, context) {
  if (process.env.NEXT_RUNTIME === 'edge') {
    return require('./on-request-error.edge').default(error, request, context)
  } else {
    return require('./on-request-error.node').default(error, request, context)
  }
}
```

### مزایا، معایب و ملاحظات عملیاتی

استفاده از `onRequestError` منطق گزارش‌دهی خطا را از درخت کامپوننت‌ها به یک نقطه ورود مرکزی در سیستم منتقل می‌کند که این امر کدهای گزارش‌دهی تکراری را در صفحات مختلف از بین می‌برد. با این حال، باید موارد زیر را در نظر بگیرید:

1. **سربار شبکه در مسیرهای پرتردد (Hot Paths):** از آنجا که `onRequestError` در هنگام مدیریت خطا به صورت همگام (Synchronous) اجرا می‌شود، ارسال درخواست‌های `fetch` مسدودکننده در درون آن می‌تواند به طور جزئی تأخیر تحویل پاسخ خطا به کلاینت‌ها را افزایش دهد. مطمئن شوید که اندپوینت‌های جمع‌آوری متریک شما از کارایی بالا و مقاومت لازم برخوردارند.
2. **تفاوت‌های کانتکست ران‌تایم:** خطاهای پرتاب‌شده در توابع ران‌تایم Edge رفتار متفاوتی با خطاهای فرآیندهای Node.js دارند. اگر ران‌تایم Edge را هدف قرار می‌دهید، همیشه بررسی کنید که SDKهای تله‌متری شخص ثالث شما از آن پشتیبانی کنند، یا با استفاده از `process.env.NEXT_RUNTIME` مسیرهای کد خود را به صورت شرطی تفکیک کنید.
3. **نمونه‌های خطای کپسوله‌شده (Wrapped):** پارامتر `error` ارسال‌شده به `onRequestError` دارای تایپ `unknown` است و ممکن است به‌جای کلاس خطای سفارشی اصلی شما، نشان‌دهنده یک کپسول‌کننده پردازش‌شده توسط React باشد. همیشه ویژگی `digest` را برای گروه‌بندی دقیق خطاها در داشبورد مانیتورینگ خود بررسی کنید.

### منابع

- [مستندات Next.js: فایل instrumentation.js](https://nextjs.org/docs/app/api-reference/file-conventions/instrumentation)
