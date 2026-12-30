---
title: "نکته‌ی حرفه‌ای Nuxt: استفاده‌ی صحیح از createUseFetch برای کلاینت‌های API سفارشی و مسیرهای تایپ‌شده"
description: "به جای wrapperهای دستی useFetch از ماکروی کامپایلری createUseFetch در Nuxt استفاده کنید، حالت آبجکت یا تابع را آگاهانه برگزینید و مسیرهای API خارجی را تایپ کنید."
date: 2026-12-30
cover: /images/blog/2026-12-30-nuxt-create-use-fetch-patterns.svg
tags: [nuxt, pro-tip, data-fetching, typescript]
draft: false
---

تیم‌ها معمولاً [`useFetch`](https://nuxt.com/docs/4.x/api/composables/use-fetch) را در یک تابع کمکی دستی قرار می‌دهند تا یک `baseURL` مشترک داشته باشند، یک نمونه `$fetch` سفارشی را متصل کنند، یا گزینه‌های پیش‌فرض را در آن بگنجانند. در Nuxt 4، [`createUseFetch`](https://nuxt.com/docs/4.x/api/composables/create-use-fetch) جایگزین این wrapperهای دستی شده است؛ اما برخورد با آن مانند یک تابع کارخانه‌ای (factory function) معمولی در زمان اجرا، باگ‌های ظریفی در زمینه‌ی تزریق کلید، اسکوپ نمونه‌ی Nuxt و اولویت گزینه‌ها ایجاد می‌کند.

## الگوی مشکل‌ساز

هنگام پیکربندی کلاینت‌های API مشترک، دو ضدالگو به کرات دیده می‌شوند:

```ts
// ❌ 1. Manual wrapper function around useFetch
export function useAPI(url: string, options: Record<string, any> = {}) {
  return useFetch(url, {
    $fetch: useNuxtApp().$api as typeof $fetch,
    ...options,
  })
}

// ❌ 2. Calling useNuxtApp() inside plain-object createUseFetch
export const useBrokenAPI = createUseFetch({
  $fetch: useNuxtApp().$api as typeof $fetch,
})
```

wrapper دستی، overloadهای کامل و استنتاج نوع بازگشتی `useFetch` را از دست می‌دهد، مگر اینکه امضاهای جنریک آن را به صورت دستی بازتولید کنید؛ همچنین wrapperهای سفارشی که خارج از قرارداد این ماکرو قرار می‌گیرند، ممکن است تزریق خودکار کلیدهای de-duplication در زمان بیلد توسط Nuxt را مختل کنند. قطعه‌کد دوم نیز بلافاصله در زمان اجرا با خطا مواجه می‌شود، زیرا آبجکت ساده در اسکوپ ماژول ارزیابی می‌شود؛ جایی که هیچ نمونه‌ای از اپلیکیشن Nuxt وجود ندارد تا [`useNuxtApp()`](https://nuxt.com/docs/4.x/api/composables/use-nuxt-app) بتواند آن را بخواند.

## چرا createUseFetch به قوانین ماکرو و حالت تابعی نیاز دارد

`createUseFetch` یک تابع کمکی معمولی نیست؛ بلکه یک **ماکروی کامپایلری** است. Nuxt برای تزریق کلیدهای de-duplication در زمان بیلد به تحلیل استاتیک متکی است که این امر تنها زمانی کار می‌کند که `createUseFetch` به عنوان یک متغیر **exportشده** در پوشه‌ی `composables/` (یا دایرکتوری دیگری که توسط کامپایلر Nuxt اسکن می‌شود) تعریف شده باشد. قرار دادن آن در یک factory غیرexportشده، انتقال آن به پوشه‌ی utility که اسکن نمی‌شود، یا پیچیدن دوباره‌ی `useFetch` در توابع دلخواه، این تبدیل (transform) را دور می‌زند.

تمایز بین دو امضای آن نیز به همان اندازه اهمیت دارد:

1. **حالت پیش‌فرض (آبجکت ساده):** گزینه‌هایی که به `createUseFetch({ ... })` پاس داده می‌شوند به عنوان مقادیر پیش‌فرض عمل می‌کنند و هر فراخوانی‌کننده می‌تواند در هر فراخوانی آن‌ها را بازنویسی (override) کند.
2. **حالت بازنویسی (تابع):** گزینه‌هایی که از `createUseFetch((callerOptions) => ({ ... }))` برگردانده می‌شوند در محل فراخوانی اجرا شده و گزینه‌های فراخوانی‌کننده را **بازنویسی** می‌کنند، مگر اینکه `callerOptions` را صراحتاً spread کنید.

## الگوی بهبودیافته

هنگام تزریق یک کلاینت `$fetch` ارائه‌شده توسط پلاگین یا خواندن کانتکست زمان اجرای Nuxt، به سراغ امضای تابعی بروید تا `useNuxtApp()` درون کانتکست setup هر محل فراخوانی اجرا شود:

```ts
// app/composables/useAPI.ts
export const useAPI = createUseFetch(callerOptions => ({
  $fetch: useNuxtApp().$api as typeof $fetch,
  ...callerOptions,
}))
```

به ترتیب spread دقت کنید. قرار دادن `...callerOptions` پس از `$fetch` به فراخوانی‌کنندگان اجازه می‌دهد در صورت نیاز `$fetch` را بازنویسی کنند یا طبق معمول `lazy`، `query` و `transform` را ارسال نمایند. اگر در عوض به اعمال محدودیت سخت‌گیرانه نیاز دارید — مثلاً قفل کردن `baseURL` یا اجبار هدرهای احراز هویت تا یک کامپوننت نتواند به اشتباه درخواست‌ها را به جای دیگری هدایت کند — کلیدهای اجباری را *پس از* `...callerOptions` قرار دهید یا برای آن فیلدها spread را حذف کنید:

```ts
// app/composables/useInternalAPI.ts
export const useInternalAPI = createUseFetch(callerOptions => ({
  ...callerOptions,
  baseURL: 'https://api.nuxt.com',
}))
```

زمانی که تنها به پیش‌فرض‌های استاتیک و قابل بازنویسی مانند `baseURL` یا `lazy: true` نیاز دارید، از همان شکل آبجکت ساده استفاده کنید:

```ts
// app/composables/usePublicAPI.ts
export const usePublicAPI = createUseFetch({
  baseURL: 'https://api.nuxt.com',
  lazy: true,
})
```

در این حالت، فراخوانی‌کنندگان می‌توانند `baseURL` را در یک درخواست خاص بازنویسی کنند (`usePublicAPI('/modules', { baseURL: 'https://other-api.com' })`) بدون اینکه نیازی به بازنویسی composable باشد.

## تایپ کردن APIهای خارجی بدون آلوده کردن مسیرهای اپلیکیشن

از نسخه‌ی Nuxt 4.6 به بعد، `createUseFetch` یک ویژگی `routes` می‌پذیرد تا بتوانید اندپوینت‌های شخص ثالث را مستقیماً روی composable کلاینت تایپ کنید. این قابلیت حتی زمانی که `experimental.routeTypedFetch` غیرفعال است نیز کار می‌کند:

```ts
// app/composables/usePetStore.ts
import type { DynamicParam, Endpoint } from 'nuxt/app'

interface Pet {
  id: number
  name: string
}

interface PetStoreRoutes {
  '/pets': {
    [Endpoint]: {
      GET: { response: Pet[], query: { limit?: number } }
      POST: { response: Pet, body: { name: string } }
    }
    [DynamicParam]: {
      [Endpoint]: { GET: { response: Pet } }
    }
  }
}

export const usePetStore = createUseFetch({
  baseURL: 'https://api.example.com',
  routes: {} as PetStoreRoutes,
})
```

درون یک کامپوننت، `data` و گزینه‌های درخواست از `PetStoreRoutes` استنتاج می‌شوند:

```vue
<script setup lang="ts">
const { data: pets } = await usePetStore('/pets', { query: { limit: 10 } })
const { data: pet } = await usePetStore('/pets/42')
await usePetStore('/pets', { method: 'post', body: { name: 'Rex' } })
</script>
```

تنها تایپِ `routes` بررسی می‌شود؛ مقدار جایگزین `{}` پیش از اجرای هر درخواستی کنار گذاشته می‌شود. مسیرها **دقیقاً به همان شکلی که نوشته شده‌اند** تطبیق داده می‌شوند — پیشوند `baseURL` را به آن‌ها اضافه نکنید. نکته مهم این است که این مسیرهای تعریف‌شده در `usePetStore` ایزوله باقی می‌مانند و با تایپ مسیرهای سرور Nuxt شما ادغام نمی‌شوند؛ بنابراین `$fetch` و `useFetch` معمولی دست‌نخورده باقی می‌مانند. اگر یک اسکیما OpenAPI نگهداری می‌کنید، [`fetchdts`](https://github.com/unjs/fetchdts) (`compileRoutes` از `fetchdts/compiler`) می‌تواند دقیقاً همین ساختار اینترفیس را برای شما تولید کند.

به طور پیش‌فرض، غلط‌های املایی یا متدهای HTTP تعریف‌نشده همچنان کامپایل می‌شوند و به `unknown` برمی‌گردند. برای تبدیل مسیرها یا متدهای تطبیق‌نیافته به خطاهای زمان کامپایل، [`routeTypedFetch`](https://nuxt.com/docs/4.x/guide/going-further/experimental-features#routetypedfetch) و [`strictRouteTypes`](https://nuxt.com/docs/4.x/guide/going-further/experimental-features#strictroutetypes) را در `nuxt.config.ts` فعال کنید:

```ts
export default defineNuxtConfig({
  experimental: {
    routeTypedFetch: true,
    strictRouteTypes: true,
  },
})
```

## گسترش رفتار با addonها به جای wrapperها

یکی دیگر از دلایل رایجی که مهندسان `useFetch` را به صورت دستی wrap می‌کنند، افزودن رفتارهای سراسری (cross-cutting) — مانند اعتبارسنجی مجدد هنگام فوکوس شدن پنجره — و اکسپوز کردن ویژگی‌های واکنش‌پذیر (reactive) اضافی است. در Nuxt 4.6، `createUseFetch` از آرایه‌ی `addons` پشتیبانی می‌کند که با [`defineUseFetchAddon`](https://nuxt.com/docs/4.x/api/utils/define-use-fetch-addon) ساخته می‌شود:

```ts
// app/composables/useCustomFetch.ts
import { useWindowFocus } from '@vueuse/core'

const refreshOnFocus = defineUseFetchAddon({
  setup: (options: UseFetchAddonOptions<{ refreshOnFocus?: boolean }>) => {
    if (import.meta.server || !options.refreshOnFocus) {
      return
    }

    return (asyncData) => {
      const focused = useWindowFocus()
      watch(focused, (isFocused) => {
        if (isFocused) {
          asyncData.refresh()
        }
      })

      return { focused }
    }
  },
})

export const useCustomFetch = createUseFetch({
  addons: [refreshOnFocus],
})
```

تابع `setup` در یک addon پیش از `useAsyncData` اجرا می‌شود، تایپ گزینه‌های محل فراخوانی (`{ refreshOnFocus?: boolean }`) را گسترش می‌دهد و می‌تواند یک هوک پس از `useAsyncData` برگرداند که آبجکت بازگشتی را توسعه دهد.

## مصالحه‌ها و زمان مناسب برای استفاده از الگوهای دیگر

استفاده از `createUseFetch` با محدودیت‌های مشخصی همراه است:

- **محل قرارگیری برای کامپایلر:** از آنجا که یک ماکروی کامپایلری است، باید آن را به عنوان یک متغیر exportشده درون `composables/` یا دایرکتوری دیگری که توسط کامپایلر اسکن می‌شود تعریف کنید. اگر به کلاینت‌هایی نیاز دارید که به صورت پویا درون ماژول‌های کمکی غیرexportشده یا factoryهای زمان اجرا ساخته می‌شوند، `createUseFetch` ابزار مناسبی نیست.
- **بازنویسی‌های خاموش در حالت تابعی:** فراموش کردن `...callerOptions` در امضای تابعی، باعث می‌شود گزینه‌های محل فراخوانی مانند `query`، `watch` یا `lazy` بی‌صدا نادیده گرفته شوند. هر زمان که پیش‌فرض‌های اجباری را با انعطاف‌پذیری فراخوانی‌کننده ترکیب می‌کنید، ترتیب spread را با دقت بررسی نمایید.
- **محدودیت‌های مسیر استاتیک و پرچم‌های آزمایشی:** مسیرهایی که به صورت پویا در زمان اجرا ساخته می‌شوند به `unknown` تبدیل می‌شوند و اعمال خطا روی مسیرهای تعریف‌نشده نیازمند فعال‌سازی گزینه‌های آزمایشی `routeTypedFetch` و `strictRouteTypes` است که ممکن است رفتار آن‌ها در نسخه‌های آینده تغییر کند.

برای فراخوانی‌های موردی به مسیرهای سرور Nuxt خودتان که در آن‌ها پیش‌فرض‌های سراسری و addonهای سفارشی تنها یک لایه‌ی واسط غیرضروری اضافه می‌کنند، `useFetch` ساده همچنان گزینه‌ی ساده‌تری است. اما برای APIهای شخص ثالث مشترک یا کلاینت‌های `$fetch` سفارشی، یک تعریف exportشده از `createUseFetch` باعث می‌شود de-duplication، ایمنی کانتکست setup و تایپ کردن مسیرها با کامپایلر Nuxt همسو باقی بماند.

## منابع

- [Nuxt Documentation — `createUseFetch`](https://nuxt.com/docs/4.x/api/composables/create-use-fetch)
- [Nuxt Source — `packages/nuxt/src/app/composables/fetch.ts`](https://github.com/nuxt/nuxt/blob/main/packages/nuxt/src/app/composables/fetch.ts)
