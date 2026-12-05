---
title: "نکته‌ی حرفه‌ای Next.js: <Link> را به Route Handler وصل نکنید، چون prefetch ممکن است آن را پیش از کلیک اجرا کند"
description: "اگر <Link> به یک Route Handler اشاره کند، Next.js می‌تواند آن را هنگام prefetch و دوباره هنگام کلیک صدا بزند. برای دانلود از <a> ساده و برای خروج از Server Action استفاده کنید."
date: 2026-12-05
cover: /images/blog/2026-12-05-nextjs-link-route-handler-prefetch.svg
tags: [next.js, pro-tip, security]
draft: false
---

`<Link>` راه پیش‌فرض نوشتن هر href داخلی در یک اپ Next.js است و ریشه‌ی این باگ همین عادت است. لینک «دانلود CSV» یا «خروج» که به یک Route Handler اشاره می‌کند، شبیه هر ناوبری دیگری به نظر می‌رسد، اما ناوبری نیست. `<Link>` فرض می‌کند `href` یک صفحه است و رفتارش در prefetch برای نشانی‌هایی که کد اجرا می‌کنند اشتباه است.

این موضوع را با [مرجع فعلی `<Link>`](https://nextjs.org/docs/app/api-reference/components/link) که آخرین بار در ۲۰۲۶-۱۲-۰۳ به‌روز شده، بررسی کرده‌ام.

## الگوی مشکل‌دار

```tsx title="app/components/account-menu.tsx"
import Link from "next/link";

export function AccountMenu() {
    return (
        <nav>
            <Link href="/reports/export">Download CSV</Link>
            <Link href="/auth/logout">Log out</Link>
        </nav>
    );
}
```

```ts title="app/auth/logout/route.ts"
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export async function GET() {
    (await cookies()).delete("session");
    redirect("/");
}
```

هر دو لینک مثل ناوبری ساده به نظر می‌رسند. اولی یک فایل تولید می‌کند و دومی نشست را از بین می‌برد.

## چرا خراب می‌شود

مستندات این حالت خرابی را مستقیم می‌گویند. وقتی `href` به یک Route Handler اشاره کند، Next.js ممکن است نشانی را هنگام [prefetch](https://nextjs.org/docs/app/api-reference/components/link#prefetch) و دوباره پیش از ناوبری هنگام کلیک درخواست کند، و این یعنی handler اجرا می‌شود. دو نتیجه دارد:

- در دانلود فایل، handler ممکن است برای یک اقدام کاربر بیش از یک بار اجرا شود.
- در handlerهایی با عوارض جانبی، مثل خروج از حساب، عارضه ممکن است پیش از کلیک کاربر رخ دهد.

prefetch وقتی شروع می‌شود که `<Link>` وارد viewport شود، چه در ابتدا و چه با اسکرول. پس لینک خروج در هدر قابل‌مشاهده می‌تواند بدون هیچ تعاملی هنگام بارگذاری صفحه فعال شود. مستندات می‌گویند prefetch فقط در production فعال است. تله همین‌جاست: `next dev` هرگز مشکل را نشان نمی‌دهد و بعد از دیپلوی ظاهر می‌شود.

افزودن `download` به `<Link>` راه‌حل نیست. مستندات فقط می‌گویند کلیک روی چنین لینکی ناوبری سمت کلاینت را رد می‌کند و اجازه می‌دهد مرورگر فایل را دانلود کند. نمی‌گویند prefetch را غیرفعال می‌کند.

## راه‌حل

برای دانلود و هر نشانی دیگری که صفحه نیست، از anchor ساده استفاده کنید. مستندات دقیقاً همین را توصیه می‌کنند:

```tsx title="app/components/account-menu.tsx"
export function AccountMenu() {
    return (
        <nav>
            <a href="/reports/export" download>
                Download CSV
            </a>
        </nav>
    );
}
```

`<a>` ساده رفتار prefetch ندارد، پس handler وقتی اجرا می‌شود که مرورگر لینک را دنبال کند، نه زودتر.

برای اقدام‌هایی با عوارض جانبی، دیگر `GET` را محرک قرار ندهید. مستندات می‌گویند Route Handlerهای `GET` باید در هر زمان اجرای‌شان ایمن باشد و برای این‌گونه کارها `POST` را پیشنهاد می‌کنند، مثلاً [Server Action](https://nextjs.org/docs/app/getting-started/mutating-data) که از یک فرم صدا زده شود:

```tsx title="app/components/logout-button.tsx"
import { logout } from "@/app/auth/actions";

export function LogoutButton() {
    return (
        <form action={logout}>
            <button type="submit">Log out</button>
        </form>
    );
}
```

```ts title="app/auth/actions.ts"
"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export async function logout() {
    (await cookies()).delete("session");
    redirect("/");
}
```

ارسال فرم به یک اقدام آگاهانه‌ی کاربر نیاز دارد، پس prefetchِ مبتنی بر viewport نمی‌تواند آن را فعال کند. بررسی‌های مجوز را داخل خود action نگه دارید.

## `prefetch={false}` همان راه‌حل نیست

وسوسه‌انگیز است که `<Link>` را نگه دارید و `prefetch={false}` بزنید. مستندات می‌گویند `false` یعنی prefetch هرگز رخ نمی‌دهد، نه با ورود به viewport و نه با hover، و این درخواست زودهنگام را برمی‌دارد. اما نیمه‌ی دیگر مشکل را تغییر نمی‌دهد. مستندات درخواست اضافه را «پیش از ناوبری هنگام کلیک» توصیف می‌کنند و `<Link>` همچنان handler شما را صفحه فرض می‌کند. برای دانلود، `<a>` ساده عنصر درست است. برای `GET`ای که حالت را تغییر می‌دهد، عیب اصلی همان تغییر حالت است و `prefetch={false}` فقط آن را پنهان می‌کند.

## بده‌بستان‌ها و نکات احتیاطی

- **ناوبری سمت کلاینت را از دست می‌دهید.** `<a>` ساده ناوبری عادی مرورگر انجام می‌دهد. برای دانلود و نشانی‌های غیرصفحه همین را می‌خواهید. اگر مقصد صفحه‌ی واقعی است، `<Link>` را نگه دارید.
- **handlerهای ریدایرکت‌کننده هم همین‌طورند.** handlerی که فقط `redirect()` صدا می‌زند و عارضه‌ای ندارد کم‌خطرتر است، اما باز هم درخواستی است که سرور هنگام prefetch پاسخ می‌دهد. آن را در لاگ‌ها و rate limitها حساب کنید.
- **handlerهای `GET` ایدمپوتنت مشکلی ندارند.** اگر handler داده‌ی cacheپذیر برمی‌گرداند و عارضه ندارد، درخواست تکراری پهنای باند هزینه دارد، نه درستی. این نکته بیشتر برای export، تولید signed URL، خروج، unsubscribe و هر چیزی که می‌نویسد اهمیت دارد.
- **فقط در dev تست نکنید.** چون prefetch فقط در production است، روی build تولید بررسی کنید و در پنل Network (یا لاگ سرور) دنبال درخواست‌هایی بگردید که پیش از هر کلیک می‌رسند.

## وقتی الگوی اصلی مشکلی ندارد

`<Link>` به Route Handler وقتی قابل قبول است که handler یک خواندن ایمن و تکرارپذیر باشد و اجرای پیش‌دستانه‌اش برایتان مهم نباشد. حتی آن‌وقت هم توصیه‌ی مستندات استفاده از `<a>` ساده برای Route Handlerها و نشانی‌های غیرصفحه است، پس `<Link>` را برای صفحه‌ها نگه دارید.

## یک ممیزی سریع

در کدبیس خود دنبال مقدارهای `<Link href=` بگردید که به مسیرهای `route.ts` اشاره می‌کنند: `/api/...`، `/export`، `/logout`، `/unsubscribe`، `/download`. برای هر کدام بپرسید handler صفحه است، خواندن ایمن است یا تغییر حالت. صفحه‌ها همان می‌مانند. خواندن‌ها و دانلودها `<a>` می‌شوند. تغییر حالت‌ها به فرمی تبدیل می‌شوند که به یک Server Action یا handler از نوع `POST` ارسال می‌کند.

## منابع

- [Link Component, Next.js docs](https://nextjs.org/docs/app/api-reference/components/link)
