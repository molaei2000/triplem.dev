---
title: "Next.js pro tip: don't point <Link> at a Route Handler, because prefetching can run it before the click"
description: "Linking <Link> to a Route Handler lets Next.js request it during prefetch and again on click. Use a plain <a> for downloads, and a Server Action for logout."
date: 2026-12-05
cover: /images/blog/2026-12-05-nextjs-link-route-handler-prefetch.svg
tags: [next.js, pro-tip, security]
draft: false
---

`<Link>` is the default way to write every internal href in a Next.js app, and that habit is where this bug comes from. A "Download CSV" or "Log out" link that points at a Route Handler looks like any other navigation. It isn't one. `<Link>` assumes `href` is a page, and the way it behaves around prefetching is wrong for URLs that run code.

I checked this against the current [`<Link>` reference](https://nextjs.org/docs/app/api-reference/components/link), last updated 2026-12-03.

## The problematic pattern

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

Both links read as plain navigation. The first one generates a file, and the second one destroys a session.

## Why it breaks

The docs state the failure mode directly. When `href` points at a Route Handler, Next.js may request the URL during [prefetching](https://nextjs.org/docs/app/api-reference/components/link#prefetch) and again before navigating on click, which runs the handler. Two consequences follow from that:

- For file downloads, the handler can run more than once for a single user action.
- For handlers with side effects, such as logging out, the side effect can happen before the user clicks.

Prefetching starts when a `<Link>` enters the viewport, initially or through scroll. So a logout link in a visible header is a candidate to fire on page load, with no interaction at all. The docs also say prefetching is only enabled in production. That is the trap: `next dev` never shows the problem, and it appears after you deploy.

Adding `download` to the `<Link>` is not a fix. The docs only say that clicking such a link skips client-side navigation and lets the browser download the file. They don't say it disables prefetching.

## The fix

For downloads and any other URL that isn't a page, use a plain anchor. The docs recommend exactly this:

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

A plain `<a>` has no prefetch behaviour, so the handler runs when the browser follows the link and not before.

For actions with side effects, stop using `GET` as the trigger. The docs say `GET` Route Handlers should be safe to run at any time, and recommend a `POST`, for example a [Server Action](https://nextjs.org/docs/app/getting-started/mutating-data) called from a form:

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

A form submission needs a deliberate user gesture, so a viewport-driven prefetch can't trigger it. Keep any authorisation checks inside the action itself.

## `prefetch={false}` is not the same fix

It is tempting to keep the `<Link>` and add `prefetch={false}`. The docs say `false` means prefetching never happens, on entering the viewport or on hover, which removes the early request. It does not change the other half of the problem. The docs describe the extra request as happening "before navigating on click", and a `<Link>` is still treating your handler as a page. For a download, a plain `<a>` is the honest element. For a state-changing `GET`, the real defect is that it changes state, and `prefetch={false}` only hides that.

## Trade-offs and caveats

- **You lose client-side navigation.** A plain `<a>` does a normal browser navigation. For downloads and non-page URLs that is what you want. If the target is a real page, keep `<Link>`.
- **Redirecting handlers behave the same.** A handler that only calls `redirect()` and has no side effects is lower risk, but it is still a request your server answers on prefetch. Count it in your logs and rate limits.
- **Idempotent `GET` handlers are fine.** If a handler returns cacheable data and has no side effects, a duplicate request costs bandwidth, not correctness. The tip matters most for exports, signed-URL generation, logout, unsubscribe and anything that writes.
- **Don't test it in dev only.** Because prefetching is production-only, verify in a production build and watch the Network panel (or your server logs) for requests that arrive before any click.

## When the original pattern is fine

A `<Link>` to a Route Handler is acceptable when the handler is a safe, repeatable read and you don't mind it being requested speculatively. Even then, the docs' guidance is to use a plain `<a>` for Route Handlers and other non-page URLs, so reserve `<Link>` for pages.

## A quick audit

Search your codebase for `<Link href=` values that point at `route.ts` paths: `/api/...`, `/export`, `/logout`, `/unsubscribe`, `/download`. For each one, ask whether the handler is a page, a safe read or a mutation. Pages stay as they are. Reads and downloads become `<a>`. Mutations become a form that posts to a Server Action or a `POST` handler.

## Sources

- [Link Component, Next.js docs](https://nextjs.org/docs/app/api-reference/components/link)
