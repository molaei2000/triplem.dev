---
title: "Next.js pro tip: redirect() and notFound() throw, so a try/catch around them swallows the navigation"
description: "redirect() and notFound() work by throwing. Wrap them in try/catch and your catch block eats the navigation. Move the call out of the try, or rethrow."
date: 2026-12-01
cover: /images/blog/2026-12-01-nextjs-redirect-try-catch.svg
tags: [next.js, pro-tip, error-handling]
draft: false
---

A defensive `try/catch` around a data fetch is normal. A `notFound()` or `redirect()` inside that `try` is the bug. Both functions end the render by throwing an internal error, and a catch block that logs and moves on turns your 404 or redirect into a page that renders as if nothing happened. Nothing fails loudly, so it tends to survive code review.

This tip checks the behaviour against the current docs: [`redirect`](https://nextjs.org/docs/app/api-reference/functions/redirect) (last updated 2026-07-28) and [`unstable_rethrow`](https://nextjs.org/docs/app/api-reference/functions/unstable_rethrow) (last updated 2026-03-03).

## The problematic pattern

```tsx title="app/post/[id]/page.tsx"
import { notFound } from "next/navigation";

export default async function Page({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    let post;

    try {
        post = await fetch(`https://api.example.com/posts/${id}`).then((res) => {
            if (res.status === 404) notFound(); // throws...
            if (!res.ok) throw new Error(res.statusText);
            return res.json();
        });
    } catch (err) {
        console.error(err); // ...and lands here
    }

    return <h1>{post?.title}</h1>; // renders with post === undefined
}
```

The `unstable_rethrow` docs use almost exactly this shape to illustrate the problem: the error thrown by `notFound()` is caught in the `try/catch`, so `not-found.js` never renders. The `redirect` docs say the same about its own function: it throws, so call it outside the `try` block.

What makes this nasty is that the failure is silent. You get a normal `200` page with empty data, a noisy `console.error` that looks like a fetch problem, and a redirect that never happens.

## Fix 1: call it outside the try

The docs' own guidance is to keep the throwing call outside `try`. The simplest way is to let the `try` block only do the part that can genuinely fail, and branch afterwards:

```tsx title="app/post/[id]/page.tsx"
import { notFound, redirect } from "next/navigation";

async function loadPost(id: string) {
    try {
        const res = await fetch(`https://api.example.com/posts/${id}`);
        if (res.status === 404) return { kind: "missing" as const };
        if (!res.ok) return { kind: "error" as const };
        return { kind: "ok" as const, post: await res.json() };
    } catch (err) {
        console.error(err);
        return { kind: "error" as const };
    }
}

export default async function Page({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    const result = await loadPost(id);

    if (result.kind === "missing") notFound();
    if (result.kind === "error") redirect("/posts");

    return <h1>{result.post.title}</h1>;
}
```

The data function returns a discriminated union instead of throwing framework errors, and the component, which has no `try`, decides what happens. This lines up with another note in the `unstable_rethrow` docs: you may be able to avoid it entirely if you encapsulate the calls that throw and let the **caller** handle the exception. TypeScript also helps here, because `redirect` is typed as `never`, so you don't need `return redirect()` and control-flow narrowing still works after the call.

## Fix 2: rethrow when you can't restructure

Sometimes the `try` wraps a large block, or a library callback calls `notFound()` for you. The docs provide `unstable_rethrow` for that case:

```tsx
import { notFound, unstable_rethrow } from "next/navigation";

try {
    await doWork(); // may call notFound(), redirect(), or fail for real
} catch (err) {
    unstable_rethrow(err);
    console.error(err);
}
```

The docs say to call it at the top of the catch block, passing the error as the only argument, and that it also works inside a promise `.catch` handler. It rethrows Next.js's internal errors and lets everything else fall through to your handling code.

Two details matter:

- The list of internal errors is wider than `notFound()` and `redirect()`. It includes `permanentRedirect()`. If a route segment is configured to throw unless it is static, request-time APIs such as `cookies`, `headers`, `searchParams` and uncached `fetch` calls throw too, and the docs say those errors should not be caught either. The docs also note that Partial Prerendering changes this behaviour.
- Cleanup must run before the `unstable_rethrow` call or in a `finally` block, because the rethrow ends the catch block.

## Trade-offs and caveats

- **It is marked unstable.** The docs carry an "Unstable" badge and say the API is subject to change and not recommended for production. That is why restructuring (Fix 1) is the better default, and `unstable_rethrow` is the escape hatch for code you can't reshape.
- **Only use it when both kinds of errors can arrive.** The docs recommend it only if the caught exceptions may include both application errors and framework-controlled exceptions. If the `try` only wraps code that can't call these functions, you don't need it.
- **Redirect semantics depend on context.** In a streaming context, `redirect` inserts a meta tag to redirect on the client. In a Server Action it performs a client-side navigation when JavaScript is available, serves a 303 for progressive-enhancement form submissions, and otherwise a 307. Don't assume a hard HTTP redirect everywhere.
- **Client event handlers are different.** `redirect` can run during rendering in a Client Component but not inside an event handler. Use `useRouter` there.
- **Redirecting before render** is better handled in `next.config.js` or Proxy, according to the same page, if the decision doesn't depend on rendered data.

## A quick audit

Search your codebase for `notFound(` and `redirect(` and check each hit's enclosing scope. Anything inside a `try` that has a `catch` is suspect, and so is anything inside a callback passed to a helper that wraps errors, such as a generic `safe()` or `withRetry()` wrapper. Server Actions deserve the same check, since the docs call out calling `redirect` outside `try` there as well.

The pattern where the original approach is fine: a `try/catch` that wraps only a `fetch` and `res.json()`, with `notFound()` and `redirect()` placed after it. Nothing in that `try` throws framework errors, so there is nothing to rethrow.

## Sources

- https://nextjs.org/docs/app/api-reference/functions/redirect
- https://nextjs.org/docs/app/api-reference/functions/unstable_rethrow
- https://nextjs.org/blog
