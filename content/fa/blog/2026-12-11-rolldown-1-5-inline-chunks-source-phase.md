---
title: "Rolldown 1.5.0: پایدارسازی inlineChunks، ایمپورت‌های source phase در WebAssembly و HMR مبتنی بر pull در حالت dev"
description: "نسخه ۱.۵.۰ از Rolldown گزینه inlineChunks را پایدار می‌کند، ایمپورت‌های source phase را برای WebAssembly اضافه می‌کند، زمان build را تا ۲۰ درصد کاهش می‌دهد و HMR حالت dev را به تحویل مبتنی بر pull تغییر می‌دهد."
date: 2026-12-11
cover: /images/blog/2026-12-11-rolldown-1-5-inline-chunks-source-phase.svg
tags: [rolldown, vite, tooling, performance]
draft: false
---

نسخه [Rolldown v1.5.0](https://github.com/rolldown/rolldown/releases/tag/v1.5.0) که در تاریخ ۱۰ دسامبر ۲۰۲۶ منتشر شد، قابلیت inline کردن chunkها را به یک API پایدار ارتقا می‌دهد، پیشنهاد source phase imports از TC39 را برای WebAssembly و ماژول‌های external پیاده‌سازی می‌کند، سربار `import defer` را کاهش می‌دهد و زمان build را نسبت به نسخه v1.4.0 تا ۲۰ درصد سریع‌تر می‌کند. این نسخه همچنین یک تغییر ناسازگار (breaking change) در حالت dev معرفی می‌کند که شامل حرکت به سمت تحویل HMR مبتنی بر pull و کامپایل تنبل (lazy compilation) است.

برای تیم‌هایی که مستقیماً از Rolldown استفاده می‌کنند یا ادغام آن را در buildهای Vite دنبال می‌کنند، این انتشار هم بر تنظیمات پیش‌فرض تقسیم‌بندی باندل و هم بر رفتار پلاگین‌ها و dev-server تأثیر می‌گذارد.

## گزینه inlineChunks پایدار برای گراف‌های حساس به تعداد درخواست

گزینه قبلی `output.codeSplitting.experimentalInlineCommonChunks` اکنون با نام `output.codeSplitting.inlineChunks` پایدار شده و نام آزمایشی قبلی منسوخ (deprecated) شده است. به جای تولید ده‌ها chunk مشترک بسیار کوچک که باعث رفت‌وآمدهای اضافی شبکه می‌شوند، `inlineChunks` ماژول‌های مشترک کوچک را مستقیماً در chunkهایی که از آن‌ها استفاده می‌کنند تکرار و ادغام می‌کند.

```js
// rolldown.config.js
export default {
  preserveEntrySignatures: 'exports-only', // or false
  output: {
    codeSplitting: {
      inlineChunks: {
        maxSize: 10 * 1024,
      },
    },
  },
};
```

دو تغییر کاربردی در نسخه v1.5.0 استفاده از این قابلیت را در کتابخانه‌ها و اپلیکیشن‌های پروداکشن ایمن‌تر می‌کند:

- **پشتیبانی از `preserveEntrySignatures: 'exports-only'`**: پیش از این، inline کردن chunkهای مشترک مستلزم تنظیم `preserveEntrySignatures: false` بود. اکنون `'exports-only'` نیز پشتیبانی می‌شود که به ماژول‌های entry اجازه می‌دهد امضای export عمومی خود را حفظ کنند و در عین حال وابستگی‌های مشترک کوچک را در خود ادغام نمایند.
- **تکرار محدودشده**: مقدار `inlineChunks.maxDuplicatedSize` اکنون به صورت پیش‌فرض برابر `50 KiB` است که حداکثر میزان کد تکراری تولیدشده توسط Rolldown در کل باندل را محدود می‌کند.

این قابلیت همان مصالحه همیشگی inline کردن chunkها را دارد: شما حجم کل بایت‌های فشرده‌شده و استفاده مجدد از کش بین مسیرها (cross-route) را فدا می‌کنید تا در ازای آن درخواست‌های HTTP کمتر و زنجیره وابستگی (dependency waterfall) کم‌عمق‌تری داشته باشید. اگر اپلیکیشن شما مسیرهای متعددی دارد که ماژول‌های کمکی بسیار کوچکی را به اشتراک می‌گذارند، inline کردن تا یک مقدار محافظه‌کارانه برای `maxSize` سربار درخواست‌ها را بدون افزایش بیش از حد `maxDuplicatedSize` حذف می‌کند. در اپلیکیشن‌هایی با چند chunk بزرگ و ماندگار از vendorهای مشترک، inline کردن تهاجمی به ضرر کش مرورگر عمل می‌کند. جزئیات کامل در [راهنمای Inline Chunks](https://rolldown.rs/in-depth/inline-chunks) آمده است.

## ایمپورت‌های source phase و خروجی سبک‌تر برای `import defer`

نسخه Rolldown v1.5.0 پشتیبانی از [پیشنهاد source phase imports از TC39](https://github.com/tc39/proposal-source-phase-imports) را برای فایل‌های `.wasm` و ماژول‌های external با هدف‌گذاری مرورگرها، Node.js و Cloudflare Workers اضافه می‌کند.

استفاده از `import source` نمونه کامپایل‌شده `WebAssembly.Module` را بدون نمونه‌سازی (instantiate) یا اجرا در زمان import در اختیار شما قرار می‌دهد:

```js
import source addModule from './add.wasm';

const { exports } = await WebAssembly.instantiate(addModule);
console.log(exports.add(1, 2));

// Dynamic form resolves to a promise for the WebAssembly.Module
const lazyModule = await import.source('./lazy.wasm');
```

در اپلیکیشن‌های پروداکشن، جداسازی کامپایل از نمونه‌سازی زمانی اهمیت دارد که بخواهید یک ماژول کامپایل‌شده را بین Workerها منتقل کنید، در زمان اجرا آبجکت‌های import سفارشی به آن بدهید، یا نمونه‌سازی را تا زمان اجرای یک مسیر قابلیت خاص به تعویق بیندازید. برای نویسندگان پلاگین باندلر، Rolldown اکنون فاز source را به هوک‌های resolve و کانتکست پلاگین ارسال می‌کند تا لودرهای سفارشی بتوانند تشخیص دهند آیا یک ماژول به صورت source import درخواست شده است یا خیر. برای بررسی رفتار مختص هر محیط هدف، [راهنمای Source Phase Imports](https://rolldown.rs/in-depth/source-phase-imports) را ببینید.

در کنار ایمپورت‌های source phase، خروجی wrapper مربوط به `import defer` نیز به‌طور محسوسی فشرده‌تر شده است. در یک اپلیکیشن Hono با هدف Cloudflare Workers، سربار حجمی `import defer` نسبت به importهای معمولی از ۶٪ به زیر ۱٪ کاهش یافته است. همچنین یک باگ رفع شده که حفظ بایندینگ `this` و optional chaining را در فراخوانی متدهای به تعویق افتاده تضمین می‌کند.

## buildهای سریع‌تر و کاهش اوج مصرف حافظه

در مقایسه با نسخه v1.4.0، buildهای CLI در Rolldown بین ۱۳٪ تا ۲۰٪ سریع‌تر و با تا ۱۲٪ اوج مصرف حافظه کمتر اجرا می‌شوند، در حالی که buildهای Vite با استفاده از Rolldown تا ۱۵٪ سریع‌تر شده‌اند:

| بنچمارک | زمان build (v1.4.0 -> v1.5.0) | اوج مصرف حافظه |
| --- | --- | --- |
| `react-10000` | 602 ms -> 500 ms (−17%) | 947 MB -> 836 MB (−12%) |
| `react-dashboard` | 864 ms -> 690 ms (−20%) | 1,399 MB -> 1,322 MB (−6%) |
| `three` | 412 ms -> 358 ms (−13%) | 784 MB -> 699 MB (−11%) |
| `Vite, react-10000` | 695 ms -> 608 ms (−13%) | 1,051 MB -> 975 MB (−7%) |
| `Vite, react-dashboard` | 1,163 ms -> 994 ms (−15%) | 1,690 MB -> 1,676 MB (−1%) |

این اندازه‌گیری‌ها از مخزن [IWANABETHATGUY-reproduction/benchmarks](https://github.com/IWANABETHATGUY-reproduction/benchmarks/tree/bench/react-dashboard-rolldown) روی دستگاه Apple M4 Pro با فعال بودن minification و source mapها به دست آمده است. اعداد مربوط به یک ماشین تک‌نفره Apple Silicon مستقیماً و یک‌به‌یک روی کانتینرهای Linux CI با هسته‌های کمتر یا دیسک‌های کندتر تکرار نمی‌شوند، اما کاهش ۶ تا ۱۲ درصدی اوج مصرف RSS فضای تنفس بیشتری به runnerهای CI با محدودیت حافظه در زمان buildهای بزرگ با source map و minifyشده می‌دهد.

## تغییر ناسازگار در dev-server، موارد منسوخ‌شده و اصلاحات رفتاری

### HMR مبتنی بر pull و کامپایل تنبل (lazy compilation)

تنها تغییر ناسازگار (breaking change) در نسخه v1.5.0 مربوط به حالت dev است: Rolldown به تحویل HMR مبتنی بر pull با کامپایل تنبل مهاجرت می‌کند و زمانی که یک payload مربوط به HMR که قبلاً pull شده دیگر استفاده نمی‌شود، به میزبان اطلاع می‌دهد. به جای کامپایل و push کردن مشتاقانه همه ماژول‌های نامعتبرشده در زمان ویرایش، زمان اجرای dev به‌صورت تنبل کامپایل را انجام می‌دهد و به کلاینت اجازه می‌دهد آپدیت‌ها را pull کند. اگر یک wrapper سفارشی برای dev server یا سازوکار HMR روی APIهای dev در Rolldown نگهداری می‌کنید، پیش از ارتقا مطمئن شوید لایه انتقال کلاینت شما از پروتکل pull پشتیبانی می‌کند.

### موارد منسوخ‌شده و ابزارهای تشخیصی

- **منسوخ شدن `isolatedDeclarationPlugin`**: این پلاگین اکنون یک هشدار ثبت می‌کند و برای حذف در یکی از نسخه‌های minor آینده زمان‌بندی شده است. buildهای isolated declaration در TypeScript را به [rolldown-plugin-dts](https://github.com/sxzz/rolldown-plugin-dts) منتقل کنید.
- **منسوخ شدن `experimentalInlineCommonChunks`**: نام آن را به `output.codeSplitting.inlineChunks` تغییر دهید.
- **بهبودهای تشخیصی (Diagnostics)**: گزینه `experimental.onDemandWrapping` اکنون در دسترس قرار گرفته و در صورت بی‌اثر بودن هشدار می‌دهد؛ گزینه `avoidRedundantChunkLoads` زمانی که یک گراف چرخه‌ای chunk مانع ادغام می‌شود هشدار می‌دهد؛ و گزارش‌های build در devtools هوک‌های no-op جاوااسکریپت را در صدر رتبه‌بندی می‌کنند تا بتوانید پلاگین‌هایی را که کار غیرضروری بین مرزها انجام می‌دهند شناسایی کنید.

### اصلاح باگ‌های ظریف در محیط پروداکشن

چندین باگ در نسخه v1.5.0 برطرف شده که به حالات مرزی می‌پردازند و دیباگ کردن آن‌ها در خروجی باندل‌شده معمولاً بسیار دشوار است:

- **ورودی‌های مجازی مانیفست Vite**: پلاگین `rolldown_plugin_vite_manifest` اکنون ورودی‌های مجازی را به جای resolve کردن نسبت به `cwd`، با `id` خودشان کلیدگذاری می‌کند.
- **حفظ `__proto__`**: ویژگی `{ __proto__ }` هنگام تغییر نام یا inline شدن بایندینگ آن همچنان به عنوان own property باقی می‌ماند.
- **tree-shaking در dynamic import**: تمام exportهای یک dynamic import زمانی که متدی روی یک object rest binding فراخوانی می‌شود حفظ می‌شوند.
- **اجرای گروه chunk دستی**: ماژول‌های ES تولیدشده که در یک گروه دستی ادغام شده‌اند، اکنون هنگام بارگذاری chunk مربوطه اجرا می‌شوند.
- **سازگاری پیش‌فرض CJS**: عبارت `cjs.default.x` پس از یک default import دیگر به‌اشتباه به یک export سطح بالای `x` اشاره نمی‌کند.

## منابع

- https://github.com/rolldown/rolldown/releases/tag/v1.5.0
- https://rolldown.rs/in-depth/inline-chunks
- https://rolldown.rs/in-depth/source-phase-imports
- https://github.com/tc39/proposal-source-phase-imports
- https://github.com/IWANABETHATGUY-reproduction/benchmarks/tree/bench/react-dashboard-rolldown
- https://github.com/sxzz/rolldown-plugin-dts
