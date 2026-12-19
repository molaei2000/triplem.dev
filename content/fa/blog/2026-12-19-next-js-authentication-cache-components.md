---
title: "Next.js Pro Tip: Implement Authentication with Cache Components"
description: "Learn how to read user sessions, stream authenticated UI with Suspense, and securely cache session-derived data when using Next.js Cache Components."
date: 2026-12-19
cover: /images/blog/2026-12-19-next-js-authentication-cache-components.svg
tags: [next.js, pro-tip, caching, security, performance]
draft: false
---

هنگامی که قابلیت `cacheComponents` در Next.js فعال است، خواندن نشست‌های کاربری (Sessions) به‌صورت پویا در زمان درخواست (Request Time) انجام می‌شود و نمی‌توان آن‌ها را درون پوسته استاتیک (Static Shell) پیش‌رندر (Prerender) کرد. تلاش برای خواندن کوکی‌ها یا پارامترهای درخواست در خارج از یک مرز ایزوله‌سازی مناسب، خطاهای اعتبارسنجی ناوبری فوری یا خطاهای بیلد را در پی خواهد داشت.

برای حفظ عملکرد بهینه در سراسر اپلیکیشن، رابط کاربری احراز هویت‌شده باید پشت یک مرز `<Suspense>` استریم (Stream) شود، در حالی که داده‌های مشتق‌شده از نشست به‌دستیابی ایزوله شده و کش می‌شوند.

### مسئله

اگر تلاش کنید نشست کاربر را به‌طور سراسری در سطح لایوت (Layout) ارزیابی کنید یا کوکی‌ها را درون یک تابع کش‌شده استاندارد بخوانید، بهینه‌سازی‌های رندرینگ Next.js را مختل می‌کنید:
- دستورات ساده `use cache` یا `use cache: remote` نمی‌توانند تابع `cookies()` را فراخوانی کنند یا اعتبارسنچی‌های زمانی وابسته به درخواست (مانند تأیید انقضای توکن با یک تابع unseal) را مدیریت کنند.
- یک `await` سطح بالا روی نشست کاربری درون یک لایوت، کل سگمنت و فرزندان آن را پشت آن درخواست نگه می‌دارد و پیش‌رندرینگ پوسته استاتیک شما را از بین می‌برد.

### الگوی بهبودیافته

ابتدا، `cacheComponents` را در فایل تنظیمات خود فعال کنید:

```ts filename="next.config.ts"
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  cacheComponents: true,
}

export default nextConfig
```

سپس، با استفاده از `use cache: private` درون کمکی بررسی نشست خود، یک لایه دسترسی به داده پیاده‌سازی کنید. یک محدوده خصوصی (Private Scope) به‌طور کامل در مرورگر باقی می‌ماند و هرگز روی سرور کش نمی‌شود که این امر امکان اعتبارسنجی امن کوکی‌ها و توکن‌های وابسته به زمان را فراهم می‌کند:

```tsx filename="lib/auth.ts"
import 'server-only'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { unsealData } from 'iron-session'

type SessionData = { userId?: string }
export type User = { id: string; name: string }

export async function getCurrentUser(): Promise<User> {
  'use cache: private'

  const cookie = (await cookies()).get('app_session')?.value
  if (!cookie) redirect('/login')

  const { userId } = await unsealData<SessionData>(cookie, { password: process.env.SESSION_PASSWORD! })
  if (!userId) redirect('/login')

  return { id: userId, name: 'Verified User' }
}
```

کامپوننتی که این کاربر را مصرف می‌کند درون یک مرز `<Suspense>` قرار دهید. این کار تضمین می‌کند که هر چیزی خارج از این مرز به شکل استاتیک پیش‌رندر شود، در حالی که وضعیت کاربر به‌صورت ناهمگام (Asynchronous) استریم می‌شود:

```tsx filename="app/page.tsx"
import { Suspense } from 'react'
import { getCurrentUser } from '@/lib/auth'

export default function Page() {
  return (
    <main>
      <StaticAnnouncements />
      <Suspense fallback={<p>Loading your dashboard…</p>}>
        <Dashboard />
      </Suspense>
    </main>
  )
}

async function Dashboard() {
  const user = await getCurrentUser()
  return <h1>Welcome, {user.name}</h1>
}
```

برای کش کردن داده‌های مشتق‌شده از نشست بدون ذخیره‌سازی اطلاعات محرمانه یا نامعتبر به‌صورت سراسری، شناسه (مانند `userId`) را استخراج کرده و با استفاده از `use cache` و `cacheTag` استاندارد آن را به درون یک تابع کش‌شده ارسال کنید:

```tsx filename="lib/data.ts"
import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { getCurrentUser } from './auth'

export async function getNotes() {
  const user = await getCurrentUser()
  return getNotesByUserId(user.id)
}

async function getNotesByUserId(userId: string) {
  'use cache'
  cacheTag(`notes:${userId}`)
  cacheLife('minutes')

  return db.query.notes.findMany({
    where: (notes, { eq }) => eq(notes.userId, userId),
  })
}
```

### دادوستدها و نکات مهم

- **سریال‌سازی متن ساده (Plain Text Serialization):** آرگومان‌های توابع کش‌شده، متغیرهای کپچرشده و مقادیر `cacheTag` به عنوان کلیدهای مپ و لیست‌های متنی ساده ذخیره می‌شوند. هرگز اطلاعات شخصی خام، توکن‌ها، رمزهای عبور یا رازهای متنی ساده را به عنوان آرگومان‌های کش یا تگ‌ها ارسال نکنید.
- **فلگ‌های مهاجرت:** هنگام به‌کارگیری Cache Components، اعتبارسنجی ناوبری فوری، مسیرهایی که نشست‌ها را می‌خوانند علامت‌گذاری می‌کند. تا زمانی که مسیرها را به صورت تدریجی مهاجرت دهید، می‌توانید با تنظیم `export const instant = false` به‌طور موقت این قابلیت را در صفحات یا لایوت‌های خاص غیرفعال کنید.

## منابع
- [مستندات Next.js: احراز هویت با مؤلفه‌های کش (Cache Components)](https://nextjs.org/docs/app/guides/authentication-with-cache-components)
