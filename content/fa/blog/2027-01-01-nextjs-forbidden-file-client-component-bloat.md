---
title: "Next.js Pro Tip: Keep forbidden.js Lightweight to Avoid Accidental Client Bundle Bloat"
description: "Learn how to use Next.js forbidden.js safely without bloating your client bundles with unused Client Components and unnecessary route overhead."
date: 2027-01-01
cover: /images/blog/2027-01-01-nextjs-forbidden-file-client-component-bloat.svg
tags: [next.js, pro-tip, security, performance, routing]
draft: false
---

هنگام مدیریت مرزهای احراز هویت (Authorization Boundaries) در App Router فریم‌ورک Next.js، توسعه‌دهندگان اغلب برای مدیریت مناسب خطاهای کنترل دسترسی، روی فایل‌های با قرارداد نام‌گذاری خاص (Special File Conventions) حساب می‌کنند. فایل آزمایشی `forbidden.js` (که در نسخه `v15.1.0` معرفی شد) زمانی که تابع `forbidden` در کدهای برنامه شما فراخوانی شود، یک رابط کاربری سفارشی را رندر می‌کند.

اگرچه این فایل مکانیزمی تمیز برای مدیریت خطاهای کنترل دسترسی فراهم می‌کند — و کُد وضعیت مناسب `403` را پیش از شروع استریم (Streaming)، یا وضعیت `200` را به همراه رابط کاربری forbidden در صورت فراخوانی پس از شروع استریم، به همراه تگ تزریق‌شده `<meta name="robots" content="noindex" />` برمی‌گرداند — اما رفتار آن در بارگذاری باندل (Bundle-loading) دارای پیامدهای پنهانی در زمینه عملکرد است که مهندسان ارشد باید به آن‌ها توجه کنند.

### اشتباه رایج

یک تله‌ی پرتکرار هنگام پیاده‌سازی `forbidden.tsx` (یا `forbidden.jsx`) این است که با آن مانند یک صفحه خطای تعاملی استاندارد رفتار شود و کتابخانه‌های سنگین رابط کاربری، عناصر فرم پیشرفته، یا مدیریت‌کننده‌هایstate سمت کلاینت مستقیماً به درون فایل ایمپورت شوند.

به دلیل نحوه باندل کردن فایل‌های خاص توسط Next.js، این فریم‌ورک هر فایل `forbidden.js` را به همراه *تمامی* مسیرهای زیرمجموعه آن ارسال می‌کند، حتی اگر تابع `forbidden()` در طول یک سشن معمولی کاربر هرگز فراخوانی نشود. اگر کامپوننت forbidden شما عناصر تعاملی‌ای را که به عنوان Client Component ساخته شده‌اند ایمپورت کند، آن وابستگی‌ها به درون باندل‌های کلاینتِ مسیرهای سالم و مجازِ زیرمجموعه آن بخش کشیده می‌شوند.

این الگوی مشکل‌ساز را در نظر بگیرید:

```tsx filename="app/dashboard/forbidden.tsx"
// Problematic: Importing heavy interactive components into a forbidden file
'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ComplexFeedbackModal } from '@/components/feedback-modal'

export default function Forbidden() {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div>
      <h2>Forbidden</h2>
      <p>You are not authorized to access this resource.</p>
      <Button onClick={() => setIsOpen(true)}>Report Access Issue</Button>
      {isOpen && <ComplexFeedbackModal />}
    </div>
  )
}
```

### چرا این روش مشکل‌ساز است؟

۱. **تورم غیرضروری باندل کلاینت:** از آنجایی که Next.js فایل `forbidden.js` را به صورت پیش‌گیرانه با تمام مسیرهای زیرمجموعه آن مرتبط می‌کند، ایمپورت کردن Client Componentها (با دستور `'use client'`)، هزینه اجرای جاوا اسکریپت و وزن گراف ماژول را به هر بازدیدکننده‌ای تحمیل می‌کند؛ صرف‌نظر از اینکه آن‌ها دسترسی مجاز دارند یا خیر.
۲. **پارس کردن هدررفته ترد اصلی (Main-Thread):** کاربرانی که دسترسی‌های معتبر دارند و هرگز به سناریوی خطای `403` بر نمی‌خورند، همچنان تعاریف ماژول را برای قابلیت‌های تعاملی‌ای که هرگز فعال نخواهند کرد، دانلود و پارس می‌کنند.
۳. **نکات ظریف کدهای وضعیت HTTP:** همان‌طور که در مستندات رسمی ذکر شده است، پیش از شروع استریم، Next.js یک کد وضعیت سخت‌گیرانه `403` برمی‌گرداند. به محض شروع استریم، کد وضعیت روی `200` باقی می‌ماند در حالی که رابط کاربری forbidden رندر می‌شود. ترکیب کردن این موضوع با منطق سنگین کلاینت، مرزهای استریم رندرینگ شما را به شکلی غیرضروری پیچیده می‌کند.

### الگوی بهبودیافته

برای جلوگیری از سربار غیرضروری سمت کلاینت در صفحات مجاز، فایل `forbidden.js` خود را به شدت به عنوان یک Server Component و با استفاده از عناصر بومی (Native) یا پری‌میتیوهای سبک‌وزن نگه دارید و برای ناوبری به نشانه‌گذاری‌های رندر شده در سرور مانند کامپوننت‌های `<Link>` اتکا کنید:

```tsx filename="app/dashboard/forbidden.tsx"
import Link from 'next/link'

export default function Forbidden() {
  return (
    <div>
      <h2>Forbidden</h2>
      <p>You are not authorized to access this resource.</p>
      <Link href="/">Return Home</Link>
    </div>
  )
}
```

### مباحث سنجه‌ای و پیچیدگی عملیاتی

- **محدودیت‌های تعاملی:** با محدود کردن `forbidden.js` به Server Componentها و اجتناب از ایمپورت‌های سنگین کلاینت، شما جریان‌های بازیابی تعاملی پیچیده (مانند فرم‌های پشتیبانی درون‌خطی یا درخواست‌های دسترسی بلادرنگ) را مستقیماً روی صفحه خطا از دست می‌دهید. کاربران باید از طریق تگ‌های انکر استاندارد یا کامپوننت‌های `<Link>` به صفحه اصلی یا یک URL پشتیبانی مشخص بازگردند.
- **طراحی محدوده بخش‌ها (Segment Scope Design):** برای به حداقل رساندن تأثیر روی باندل و در عین حال فراهم کردن گزینه‌های بازیابی متنی، فایل `forbidden.js` خود را به جای ریشه اپلیکیشن، در اعماق بخش‌های خاصی از مسیرها قرار دهید تا مطمئن شوید تنها کاربران زیردرخت‌های حفاظت‌شده‌ی خاص، هزینه این مرز را متقبل می‌شوند.

هنگام نوشتن معماری‌های امن و با کارایی بالای Next.js، همیشه قراردادهای فایل‌های خاص خود (`forbidden.js`، `not-found.js`، `loading.js`) را ممیزی (Audit) کنید تا مطمئن شوید ناخواسته به عنوان اسب تروجان برای کتابخانه‌های سنگین جاوا اسکریپت سمت کلاینت در مسیرهای بحرانی شما عمل نمی‌کنند.

## منابع

- [Next.js forbidden API Reference](https://nextjs.org/docs/app/api-reference/file-conventions/forbidden)
