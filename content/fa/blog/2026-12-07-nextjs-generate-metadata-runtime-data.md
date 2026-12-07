---
title: "نکته‌ی Next.js: خواندن cookies() در generateMetadata کل صفحه را به زمان درخواست می‌برد؛ متادیتا را کش کنید یا dynamic علامت بزنید"
description: "با فعال بودن Cache Components، generateMetadata از قوانین هر کامپوننت دیگری پیروی می‌کند. داده‌ی زمان اجرا در آن می‌تواند بیلد را بشکند؛ از 'use cache' یا dynamic marker استفاده کنید."
date: 2026-12-07
cover: /images/blog/2026-12-07-nextjs-generate-metadata-runtime-data.svg
tags: [next.js, pro-tip, seo, caching]
draft: false
---

`generateMetadata` شبیه یک تابع جانبی در کنار صفحه به نظر می‌رسد، ولی این‌طور نیست. اجرای آن بخشی از رندر صفحه است و وقتی صفحه از Cache Components استفاده می‌کند، همان قواعد استاتیک در برابر دینامیک که برای هر کامپوننت اعمال می‌شود، برای آن هم اعمال می‌شود. نتیجه، دسته‌ای از خطاهای گیج‌کننده‌ی بیلد است، و جایی که خطا نمی‌دهد، متادیتایی که دیرتر از انتظار شما می‌رسد.

همه‌ی موارد زیر را با [مرجع فعلی `generateMetadata`](https://nextjs.org/docs/app/api-reference/functions/generate-metadata) که آخرین به‌روزرسانی‌اش ۲۰۲۶-۱۲-۰۱ است، بررسی کرده‌ام.

## الگوی مشکل‌دار

صفحه‌ای که در بقیه‌ی بخش‌ها استاتیک است و متادیتایش یک کوکی را می‌خواند:

```tsx title="app/products/[id]/page.tsx"
import { cookies } from "next/headers";

export async function generateMetadata({ params }: PageProps<"/products/[id]">) {
    const { id } = await params;
    const currency = (await cookies()).get("currency")?.value ?? "USD";
    const product = await getProduct(id);

    return { title: `${product.name} (${currency})` };
}

export default async function Page({ params }: PageProps<"/products/[id]">) {
    const { id } = await params;
    const product = await getProduct(id);
    return <ProductDetails product={product} />;
}
```

طبق مستندات، وقتی Cache Components فعال است، متادیتایی که به داده‌ی زمان اجرا (`cookies()`، `headers()`، `params`، `searchParams`) دست می‌زند یا داده‌ی بدون کش می‌گیرد، به زمان درخواست موکول می‌شود. ادامه به بقیه‌ی صفحه بستگی دارد:

- اگر بخش‌های دیگر صفحه هم به زمان درخواست موکول شده‌اند، پیش‌رندر یک static shell می‌سازد و متادیتا همراه بقیه‌ی محتوای موکول‌شده استریم می‌شود.
- اگر صفحه یا لایه‌ی دیگر کاملاً قابل پیش‌رندر است، Next.js یک انتخاب صریح می‌خواهد و خطایی می‌دهد که نام صفحه یا لایه‌ی مسئله‌دار را می‌گوید.

مستندات حالت دوم را غیرمعمول می‌داند و برای همین خطا می‌دهد: استریم متادیتا در زمان اجرا روی صفحه‌ای که می‌توانست کاملاً استاتیک باشد، تقریباً همیشه یک اشتباه است. خواندن یک کوکی فقط برای پسوند عنوان، دقیقاً همین نوع اشتباه است.

## چرا فقط مسئله‌ی خطا نیست

حتی وقتی خطا نمی‌دهد، حل شدن متادیتا روی مسیر رندر قرار دارد. مستندات [استریم متادیتا](https://nextjs.org/docs/app/api-reference/functions/generate-metadata#streaming-metadata) را توضیح می‌دهند: Next.js رابط اولیه را بدون انتظار برای `generateMetadata` می‌فرستد و بعد از حل شدن، تگ‌ها را به `<body>` اضافه می‌کند. مستندات می‌گویند رباتی که جاوااسکریپت اجرا می‌کند و کل DOM را بررسی می‌کند، مانند Googlebot، این تگ‌ها را درست تفسیر می‌کند.

رفتار با رباتی که فقط HTML می‌فهمد و جاوااسکریپت اجرا نمی‌کند (مثال مستندات: `facebookexternalhit`) فرق دارد. Next.js آن‌ها را از روی User-Agent تشخیص می‌دهد و پاسخ را تا حل شدن `generateMetadata` نگه می‌دارد تا تگ‌ها در `<head>` بنشینند. پس متادیتای کند برای خزنده‌های پیش‌نمایش لینک، TTFB را بالا می‌برد و کسانی که لینک شما را به اشتراک می‌گذارند آن را به شکل پیش‌نمایش ناقص یا دیرهنگام می‌بینند.

پس دو حالت خرابی داریم: خطای بیلدی که باید رفعش کنید، و `generateMetadata` کندی که ابزارهای پیش‌نمایش منتظرش می‌مانند.

## الگوی بهتر

اول بپرسید: آیا متادیتا واقعاً به داده‌ی زمان اجرا نیاز دارد؟ پسوند ارز در `<title>` ارزش دینامیک کردن صفحه را ندارد. اگر متادیتا فقط به داده‌ی خارجی وابسته است، همان‌طور که مستندات نشان می‌دهند آن را با `'use cache'` علامت بزنید:

```tsx title="app/page.tsx"
export async function generateMetadata() {
    "use cache";
    const { title, description } = await db.query("site-metadata");
    return { title, description };
}
```

برای مسیر دینامیک هم همین‌طور است: چیزی که تغییر می‌کند (اینجا پارامتر مسیر) را بدهید و کوکی را کنار بگذارید.

```tsx title="app/products/[id]/page.tsx"
export async function generateMetadata({ params }: PageProps<"/products/[id]">) {
    "use cache";
    const { id } = await params;
    const product = await getProduct(id);
    return { title: product.name, description: product.summary };
}
```

دو نکته از مستندات اهمیت دارد. `generateMetadata`ی کش‌شده باید مقدار serializable برگرداند و نمونه‌های `URL` در Cache Functions پشتیبانی نمی‌شوند، پس مقداری مثل `metadataBase` باید به شکل رشته (`url.toString()`) برگردانده شود. و دستور کش نیاز به فکر کردن درباره‌ی طول عمر را از بین نمی‌برد؛ اگر از آن استفاده می‌کنید، مثل هر جای دیگر آگاهانه تنظیمش کنید.

اگر متادیتا واقعاً به داده‌ی زمان اجرا نیاز دارد، آن را در صفحه صریحاً اعلام کنید. الگوی مستندات، کامپوننتی است که چیزی رندر نمی‌کند، `await connection()` را داخل یک Suspense با fallback خالی می‌گذارد و کنار محتوای استاتیک قرار می‌گیرد:

```tsx title="app/page.tsx"
import { Suspense } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";

export async function generateMetadata() {
    const token = (await cookies()).get("token")?.value;
    // ... use token to fetch personalized metadata
    return { title: "Personalized Title" };
}

const Connection = async () => {
    await connection();
    return null;
};

async function DynamicMarker() {
    return (
        <Suspense fallback={null}>
            <Connection />
        </Suspense>
    );
}

export default function Page() {
    // Do not place `await connection()` here: it would keep the
    // <article> out of the static shell.
    return (
        <>
            <article>Static content</article>
            <DynamicMarker />
        </>
    );
}
```

این marker به Next.js می‌گوید محتوای دینامیک عمدی است، و fallback خالی اجازه می‌دهد محتوای استاتیک بدون افزودن رابط بارگذاری پیش‌رندر شود.

## حذف درخواست تکراری بین متادیتا و صفحه

در قطعه‌کد اول، محصول دو بار گرفته شد: یک بار در `generateMetadata` و یک بار در صفحه. مستندات می‌گویند درخواست‌های `fetch` برای یک داده‌ی یکسان در `generateMetadata`، `generateStaticParams`، لایه‌ها، صفحه‌ها و Server Components خودکار memoize می‌شوند، و وقتی `fetch` در دسترس نیست (مثلاً فراخوانی ORM یا SDK) می‌توان از [`cache`](https://react.dev/reference/react/cache) در React استفاده کرد. پس اگر `getProduct` از کلاینت دیتابیس استفاده می‌کند، آن را بپوشانید:

```ts title="lib/products.ts"
import { cache } from "react";

export const getProduct = cache(async (id: string) => {
    return db.product.findUnique({ where: { id } });
});
```

آن‌وقت هر دو فراخوان در هر درخواست یک کوئری را به اشتراک می‌گذارند.

## مصالحه‌ها و هشدارها

- **متادیتای شخصی‌سازی‌شده به‌ندرت می‌ارزد.** پسوند عنوان که از کوکی می‌آید فقط به تب کاربر واردشده کمک می‌کند و در عوض static shell آن مسیر را از شما می‌گیرد.
- **`generateMetadata`ی کش‌شده نمی‌تواند داده‌ی زمان اجرا بخواند.** متادیتایی که باید در هر درخواست فرق کند، باید از مسیر marker برود یا دیگر متغیر نباشد.
- **استریم متادیتا را بی‌دلیل خاموش نکنید.** `htmlLimitedBots: /.*/` استریم متادیتا را غیرفعال می‌کند، ولی مستندات هشدار می‌دهند که بازنویسی آن می‌تواند زمان پاسخ را بیشتر کند و مقدار پیش‌فرض برای بیشتر موارد کافی است. فقط وقتی سراغش بروید که مشکلی را درباره‌ی نحوه‌ی خواندن تگ‌ها توسط یک کلاینت مشخص اندازه‌گیری کرده‌اید.
- **marker راه فرار است، نه پیش‌فرض.** هدف شما را مستند می‌کند. اگر همه‌جا بگذاریدش، بررسی‌ای را که اشتباه را گرفت خاموش کرده‌اید.

الگوی اولیه هنوز روی صفحه‌ی کاملاً دینامیک مشکلی ندارد، چون موکول شدن متادیتا به زمان درخواست هزینه‌ی اضافه‌ای ندارد؛ خود صفحه از قبل همین کار را می‌کند.

## منابع

- [Next.js docs: generateMetadata](https://nextjs.org/docs/app/api-reference/functions/generate-metadata)
