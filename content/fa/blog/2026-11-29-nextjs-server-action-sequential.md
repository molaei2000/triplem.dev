---
title: "نکتهٔ حرفه‌ای Next.js: Server Actionها یکی‌یکی ارسال می‌شوند، پس برای خواندنِ موازی از آن‌ها استفاده نکنید"
description: "Next.js هر Server Action را در صف هر کلاینت می‌گذارد، پس Promise.all روی آن‌ها پشت‌سرهم اجرا می‌شود. برای خواندن از Server Component، یک action تجمیعی یا Route Handler استفاده کنید."
date: 2026-11-29
cover: /images/blog/2026-11-29-nextjs-server-action-sequential.svg
tags: [next.js, pro-tip, performance]
draft: false
---

در ۷۲ ساعت گذشته چیز پایدار و تازه‌ای منتشر نشد که قبلاً پوشش نداده باشیم. [صفحهٔ releaseهای vuejs/core](https://github.com/vuejs/core/releases) فقط release candidateهای 3.6 (rc.17 در ۲۷ نوامبر) را کنار نسخهٔ پایدار 3.5.46 نشان می‌دهد، [وبلاگ Node.js](https://nodejs.org/en/blog) تازه‌ترین مطلبش را یک alpha از 27 فهرست کرده، [changelog نوکست](https://nuxt.com/changelog) از 4.7.0 به بعد فقط patchهای ماژول‌ها را دارد و [وبلاگ Next.js](https://nextjs.org/blog) مطلبی جدیدتر از پست ۱۷ نوامبر دربارهٔ advisoryهای امنیتی ندارد. نکتهٔ قبلی دربارهٔ Nuxt بود، پس امروز نوبت Next.js است. همهٔ مطالب با [راهنمای Server Actions](https://nextjs.org/docs/app/guides/server-actions) و [صفحهٔ Mutating Data](https://nextjs.org/docs/app/getting-started/mutating-data) فعلی تطبیق داده شده است.

نکته: **Next.js هر Server Action را از یک کلاینت یکی‌یکی ارسال می‌کند. اگر آن‌ها را برای بارگذاری موازی در `Promise.all` بپیچید، باز هم پشت‌سرهم اجرا می‌شوند و از چیزی که موازی به نظر می‌رسد یک waterfall ساخته‌اید.**

## اشتباه رایج

Server Actionها ساده‌ترین راه برای آوردن کد سرور به یک Client Component هستند: import، فراخوانی، await. برای همین وسوسه‌کننده‌اند که برایشان خواندن هم استفاده شود، مثلاً داشبوردی که بعد از یک کلیک سه مجموعه‌داده لازم دارد.

```tsx
// app/dashboard/ui/panel.tsx
"use client";

import { useState, useTransition } from "react";
import { getRevenue, getUsers, getErrors } from "../actions";

export function Panel() {
    const [data, setData] = useState<unknown[] | null>(null);
    const [isPending, startTransition] = useTransition();

    return (
        <button
            disabled={isPending}
            onClick={() =>
                startTransition(async () => {
                    // looks parallel, is not
                    setData(await Promise.all([getRevenue(), getUsers(), getErrors()]));
                })
            }
        >
            Load
        </button>
    );
}
```

```ts
// app/dashboard/actions.ts
"use server";

export async function getRevenue() {
    /* ... */
}
export async function getUsers() {
    /* ... */
}
export async function getErrors() {
    /* ... */
}
```

## چرا مشکل است

راهنمای Server Actions صریح است: Next.js هر Server Action را برای هر کلاینت یکی‌یکی ارسال می‌کند. اگر کاربر سه action را پشت‌سرهم و سریع فعال کند، دومی منتظر اولی می‌ماند و سومی منتظر دومی. دلیل ذکرشده سازگاری است، چون پاسخ هر action یک درخت سرور دوباره‌رندرشده دارد که باید با نتیجه‌ای که آن را ساخته یکی باشد. راهنما بعد می‌گوید برای موازی‌کردن Server Actionها از سمت کلاینت به `Promise.all` تکیه نکنید.

پس کد بالا مجموع تأخیر سه فراخوانی را می‌پردازد، نه بیشینهٔ آن‌ها را. هیچ هشداری نمی‌دهد: تایپ‌ها درست‌اند، نتیجه درست است و کندی فقط در waterfall شبکه دیده می‌شود، به شکل سه POST پشت‌سرهم به همان صفحه.

دو دلیل دیگر که خواندن از طریق action مناسب نیست:

- مرجع خود React می‌گوید Server Functionها برای mutationهایی طراحی شده‌اند که state سمت سرور را به‌روز می‌کنند و برای data fetching توصیه نمی‌شوند، و فریم‌ورک‌ها معمولاً هر بار یک action را پردازش می‌کنند و نمی‌توانند مقدار بازگشتی را cache کنند. این هشدار در [مرجع `use server`](https://react.dev/reference/rsc/use-server) آمده است.
- actionها درخواست POST هستند. semantics کش یک خواندن GET را ندارند و هر کسی که بتواند همان POST را بفرستد به آن‌ها دسترسی دارد، پس هر خواندن باید داخل خود تابع بررسی دسترسی خودش را داشته باشد.

## الگوی بهتر

راهنما سه جایگزین نام می‌برد. بر اساس جایی که داده لازم است انتخاب کنید.

**۱. در Server Component بخوانید.** اگر داده برای رندر لازم است، کلاینت را مجبور نکنید آن را بخواهد.

```tsx
// app/dashboard/page.tsx
import { getRevenue, getUsers, getErrors } from "@/lib/data";

export default async function Page() {
    const [revenue, users, errors] = await Promise.all([getRevenue(), getUsers(), getErrors()]);
    return <Panel revenue={revenue} users={users} errors={errors} />;
}
```

روی سرور چیزی این فراخوانی‌ها را صف نمی‌کند، پس `Promise.all` همان کاری را می‌کند که می‌گوید. یادتان باشد propهایی که به Client Component می‌دهید به مرورگر سریال می‌شوند، پس فقط چیزی را بدهید که پنل رندر می‌کند.

**۲. کار موازی را داخل یک Server Action انجام دهید.** اگر خواندن واقعاً با یک اقدام کاربر شروع می‌شود و می‌خواهید مدل action بماند، یک action بنویسید که روی سرور fan-out کند و یک نتیجهٔ شکل‌داده‌شده برگرداند.

```ts
// app/dashboard/actions.ts
"use server";

import { auth } from "@/lib/auth";
import { getRevenue, getUsers, getErrors } from "@/lib/data";

export async function loadDashboard() {
    const session = await auth();
    if (!session?.user) throw new Error("Unauthorized");

    const [revenue, users, errors] = await Promise.all([getRevenue(), getUsers(), getErrors()]);
    return { revenue, users, errors };
}
```

حالا کلاینت فقط یک dispatch انجام می‌دهد. راهنما یادآوری می‌کند که رفتار ترتیبی ویژگی dispatcher سمت کلاینت است و سرور actionها را صف نمی‌کند، پس `Promise.all` داخلی موازی اجرا می‌شود.

**۳. برای درخواست‌های غیر mutation از Route Handler استفاده کنید.** برای چیزی که کلاینت poll می‌کند، دوباره می‌خواند یا می‌خواهید مثل هر خواندن HTTP کش شود، راهنما به Route Handler اشاره می‌کند، که یک درخواست معمولی بیرون از صف actionهاست. داخل آن هم احراز هویت کنید.

## بده‌بستان‌ها و نکات احتیاطی

- **گزینهٔ ۲ شکل پاسخ را جفت می‌کند.** یک action تجمیعی یعنی یک شکل پاسخ. اگر سه پنل مستقل بارگذاری می‌شوند و مستقل شکست می‌خورند، حالت‌های loading و error جداگانه را از دست می‌دهید. اگر این مهم است، از Server Component با چند مرز `Suspense` جدا یا از Route Handler استفاده کنید.
- **actionهایی که revalidate می‌کنند UI هم حمل می‌کنند.** وقتی یک action `updateTag`، `revalidatePath` یا `refresh` را صدا می‌زند، cookie می‌گذارد یا redirect می‌کند، پاسخش یک RSC payload دوباره‌رندرشده برای route فعلی هم دارد. دلیل تضمین ترتیب همین است، و برای همین actionی که فقط می‌خواند و هیچ‌کدام از این‌ها را انجام نمی‌دهد فقط مقدار بازگشتی را حمل می‌کند. فقط برای «درست‌کردن» تازگی داده یک revalidate به یک خواندن اضافه نکنید.
- **صف مخصوص هر کلاینت است.** کاربران مختلف پشت سر هم صف نمی‌شوند. هزینه فقط ترتیب actionهای همان کاربر است، که یعنی یک action کند می‌تواند action بعدیِ نامرتبطی را که همان کاربر فعال کرده عقب بیندازد.
- **راهنما این رفتار را به dispatcher سمت کلاینت نسبت می‌دهد.** صدازدن همان توابع async از کد سرور یا از داخل یک action دیگر چنین صفی ندارد.

## چه زمانی الگوی اولیه اشکالی ندارد

یک خواندن تکی از طریق action که با کلیک شروع می‌شود و فوراً نشان داده می‌شود مشکلی ندارد. در هر دو حالت یک round trip می‌پردازید و نگه‌داشتن تابع کنار mutationها ممکن است ساده‌تر از افزودن Route Handler باشد. الگو فقط وقتی آسیب می‌زند که انتظار دارید چند فراخوانی همپوشانی داشته باشند یا انتظار دارید نتیجه cache شود.

برای mutationهای خالص هم ترتیب مهم‌تر از موازی‌بودن است. در `createPost` یا `deletePost` ترتیب یک مزیت است: action دوم درخت سروری را می‌بیند که نتیجهٔ اولی را دارد.

## چک‌لیست

- برای رندر صفحه لازم است؟ در Server Component بخوانید و همان‌جا از `Promise.all` استفاده کنید.
- با یک اقدام کاربر به چند مجموعه‌داده نیاز دارید؟ در یک action تجمیع کنید یا به Route Handler بروید.
- چند mutation موازی می‌خواهید؟ نخواهید. آن‌ها را در یک action ترکیب کنید تا ترتیب را خودتان تعیین کنید.
- هر چه انتخاب کردید، داخل تابع authorize کنید. gating در زمان رندر مرز امنیتی نیست.

## منابع

- [Next.js: Server Actions and Mutations](https://nextjs.org/docs/app/guides/server-actions)
- [Next.js: Mutating Data](https://nextjs.org/docs/app/getting-started/mutating-data)
- [React: use server directive](https://react.dev/reference/rsc/use-server)
- [Next.js blog](https://nextjs.org/blog)
- [vuejs/core releases](https://github.com/vuejs/core/releases)
- [Node.js blog](https://nodejs.org/en/blog)
- [Nuxt changelog](https://nuxt.com/changelog)
