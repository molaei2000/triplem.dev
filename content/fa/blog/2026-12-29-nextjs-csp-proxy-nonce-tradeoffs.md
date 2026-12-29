---
title: "Next.js Pro Tip: Implement Dynamic CSP Nonces via Proxy With Performance Trade-offs"
description: "Learn how to secure Next.js apps with request-time CSP nonces using Proxy, and understand the trade-offs regarding static rendering and CDN caching."
date: 2026-12-29
cover: /images/blog/2026-12-29-nextjs-csp-proxy-nonce-tradeoffs.svg
tags: [next.js, pro-tip, security, performance, routing]
draft: false
---

یک سیاست امنیت محتوای (CSP) قوی برای دفاع از اپلیکیشن‌های Next.js در برابر حملات اسکریپت‌نویسی بین سایت (XSS)، کلیک‌جکینگ (Clickjacking) و تزریق کد غیرمجاز ضروری است. با این حال، پیکربندی سیاست‌های سخت‌گیرانه CSP که به نانس‌های (Nonces) رمزنگاری‌شده متکی هستند، تغییرات معماری حیاتی را به همراه دارد. از آنجا که یک نانس باید منحصربه‌فرد، غیرقابل پیش‌بینی و به صورت تازه در هر درخواست تولید شود، پیاده‌سازی CSP مبتنی بر نانس، اپلیکیشن شما را از رندرینگ استاتیک خارج می‌کند و اگر با دقت بسیار بالا مدیریت نشود، کشینگ لبه (Edge Caching) پیش‌فرض را غیرفعال می‌سازد.

### مشکل: پیکربندی استاتیک در برابر نانس‌های زمان درخواست

بسیاری از تیم‌های مهندسی تلاش می‌کنند تا یک CSP مبتنی بر نانس را به صورت استاتیک در داخل فایل `next.config.js` یا از طریق هدرهای استاتیک تعریف کنند. از آنجا که صفحات استاتیک در زمان بیلد (Build) و زمانی که هیچ درخواست ورودی یا هدر پاسخی وجود ندارد کامپایل می‌شوند، رویکرد استاتیک نمی‌تواند به صورت پویا نانس‌های منحصربه‌فرد برای هر درخواست را تولید یا تزریق کند.

هنگامی که نانس‌ها را حذف می‌کنید و به وایلدکاردهای عمومی (Wildcards) یا `'unsafe-inline'` متکی می‌شوید، مرز امنیتی اپلیکیشن خود را تضعیف می‌کنید و اسکریپت‌ها و استایل‌ها را در معرض آسیب‌پذیری‌های احتمالی تزریق قرار می‌دهید. برعکس، تلاش برای اجرای تنظیمات مبتنی بر نانس بدون در نظر گرفتن استراتژی‌های رندرینگ در سطح مسیر (Route-level)، بهینه‌سازی‌های استاتیک پایین‌دستی را خراب کرده و آبشارهای درخواستی پنهانی ایجاد می‌کند.

### الگوی بهبودیافته: تولید نانس‌ها از طریق Proxy

برای پیاده‌سازی یک CSP سخت‌گیرانه مبتنی بر نانس در Next.js، از یک فایل `proxy.ts` (یا `proxy.js`) برای تولید یک رشته تصادفی رمزنگاری‌شده با انکودینگ base64 (`crypto.randomUUID()`) برای هر درخواست ورودی استفاده کنید. این پروکسی هدر CSP حاوی نانس را هم در هدرهای درخواست (از طریق هدر `x-nonce`) و هم در هدرهای پاسخ تزریق می‌کند و به Next.js اجازه می‌دهد تا به طور خودکار نانس را به اسکریپت‌های فریمورک، باندل‌های مختص صفحه و المان‌های درون‌خطی (Inline) متصل کند.

```ts filename="proxy.ts"
import { NextRequest, NextResponse } from 'next/server'

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const isDev = process.env.NODE_ENV === 'development'
  const cspHeader = `
    default-src 'self';
    script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''};
    style-src 'self' 'nonce-${nonce}';
    img-src 'self' blob: data:;
    font-src 'self';
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-ancestors 'none';
    upgrade-insecure-requests;
`
  const contentSecurityPolicyHeaderValue = cspHeader
    .replace(/\s{2,}/g, ' ')
    .trim()

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set(
    'Content-Security-Policy',
    contentSecurityPolicyHeaderValue
  )

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  })
  response.headers.set(
    'Content-Security-Policy',
    contentSecurityPolicyHeaderValue
  )

  return response
}

export const config = {
  matcher: [
    {
      source: '/((?!api|_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
}
```

هنگامی که پروکسی هدر `x-nonce` را متصل کرد، کامپوننت‌های سرور (Server Components) می‌توانند با استفاده از تابع ابزار `headers` نانس را بخوانند و آن را به ادغام‌های اسکریپت شخص ثالث مانند گوگل تگ منیجر (Google Tag Manager) منتقل کنند:

```tsx filename="app/page.tsx"
import { headers } from 'next/headers'
import Script from 'next/script'

export default async function Page() {
  const nonce = (await headers()).get('x-nonce')

  return (
    <Script
      src="https://www.googletagmanager.com/gtag/js"
      strategy="afterInteractive"
      nonce={nonce}
    />
  )
}
```

### مصالحه‌های معماری و پیچیدگی عملیاتی

پذیرش یک CSP مبتنی بر نانس از طریق Proxy به طور اساسی نحوه رفتار اپلیکیشن شما را در محیط پروداکشن تغییر می‌دهد:

۱. **اجبار به رندرینگ پویا (Dynamic Rendering)**: از آنجا که یک نانس تازه در هر درخواست محاسبه می‌شود، صفات وابسته به هدر CSP باید رندرینگ پویا را انتخاب کنند. شما می‌توانید این رفتار را به صراحت با استفاده از تابع ابزار `connection()` از `next.server` اعمال کنید.
۲. **از دست رفتن بهینه‌سازی استاتیک و ISR**: تولید استاتیک (Static Generation)، بازسازی افزایشی استاتیک (ISR) و کشینگ لبه سنتی CDN برای صفحاتی که به نانس‌های زمان درخواست نیاز دارند غیرفعال می‌شوند، مگر اینکه تحولات هدر پیشرفته workerهای لبه (Edge-worker) را پیکربندی کنید.
۳. **عدم سازگاری با رندرینگ جزئی پویا (PPR)**: قابلیت PPR به پوسته‌های استاتیک (Static Shells) تولید شده در زمان بیلد متکی است. از آنجا که اسکریپت‌های پوسته استاتیک به نانس زمان درخواست دسترسی ندارند، پیاده‌سازی‌های CSP مبتنی بر نانس در حال حاضر با پوسته‌های PPR سازگار نیستند.
۴. **تأثیر بر عملکرد**: زمان بارگذاری اولیه صفحه ممکن است به دلیل رندرینگ سمت سرور اجباری در هر ناوبری افزایش یابد و تقاضاهای حافظه و پردازنده بیشتری را روی زیرساخت میزبانی شما قرار دهد.

### چه زمانی از CSP استاتیک بدون نانس استفاده کنیم

اگر اپلیکیشن شما داده‌های با حساسیت بالا را مدیریت نمی‌کند یا با الزامات قانونی سخت‌گیرانه‌ای که حذف `'unsafe-inline'` را ایجاب می‌کنند روبه‌رو نیست، یک CSP استاتیک ساده که مستقیماً در `next.config.js` تعریف شده است، از سربار زمان اجرا جلوگیری کرده و سطوح کش استاتیک را حفظ می‌کند:

```js filename="next.config.js"
const isDev = process.env.NODE_ENV === 'development'

const cspHeader = `
    default-src 'self';
    script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''};
    style-src 'self' 'unsafe-inline';
    img-src 'self' blob: data:;
    font-src 'self';
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-ancestors 'none';
    upgrade-insecure-requests;
`

module.exports = {
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: cspHeader.replace(/\n/g, ''),
          },
        ],
      },
    ]
  },
}
```

مدل تهدید سازمان خود را در برابر بودجه‌های میزبانی بسنجید: هنگامی که انطباق امنیتی غیرقابل مذاکره است از نانس‌های سخت‌گیرانه با رندرینگ پویا استفاده کنید، و هنگامی که به حداکثر رساندن نرخ هیت کش لبه (Edge cache hit rates) هدف اصلی عملیاتی است، به هدرهای استاتیک یا ویژگی‌های تجربی یکپارچگی زیرمنبع (SRI) تکیه کنید.

## منابع
- [مستندات سیاست امنیت محتوای Next.js](https://nextjs.org/docs/app/guides/content-security-policy)
