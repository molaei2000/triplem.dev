---
title: "Next.js pro tip: Server Actions dispatch one at a time, so don't use them for parallel reads"
description: "Next.js queues Server Actions per client, so Promise.all over them runs in sequence. Use Server Components, one batched action or a Route Handler for reads instead."
date: 2026-11-29
cover: /images/blog/2026-11-29-nextjs-server-action-sequential.svg
tags: [next.js, pro-tip, performance]
draft: false
---

Nothing stable and new landed in the last 72 hours that we haven't covered. The [vuejs/core releases page](https://github.com/vuejs/core/releases) shows only release candidates for 3.6 (rc.17 on 27 Nov) next to the stable 3.5.46, the [Node.js blog](https://nodejs.org/en/blog) lists a 27 alpha as its newest post, the [Nuxt changelog](https://nuxt.com/changelog) has only module patches since 4.7.0, and the [Next.js blog](https://nextjs.org/blog) has nothing newer than the 17 November post on security advisories. The last pro tip was about Nuxt, so today is Next.js. Everything below is checked against the current [Server Actions guide](https://nextjs.org/docs/app/guides/server-actions) and the [Mutating Data page](https://nextjs.org/docs/app/getting-started/mutating-data).

The tip: **Next.js dispatches Server Actions from a client one at a time. If you wrap them in `Promise.all` to load data in parallel, they still run in sequence, and you've built a waterfall out of something that looks parallel.**

## The common mistake

Server Actions are the easiest way to get server code into a Client Component: import, call, await. That makes them tempting for reads, such as a dashboard that needs three datasets after a click.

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

## Why it's a problem

The Server Actions guide is explicit: Next.js dispatches Server Actions one at a time per client. If a user triggers three in quick succession, the second waits for the first and the third waits for the second. The stated reason is consistency, since each action's response carries a re-rendered server tree that must match the result that produced it. The guide then says not to rely on `Promise.all` to parallelize Server Actions from the client.

So the code above costs the sum of the three latencies, not the maximum. Nothing warns you: the types are fine, the result is correct, and the slowdown only shows in a network waterfall, as three POSTs to the same page back to back.

Two more things make reads through actions a poor fit:

- React's own reference says Server Functions are designed for mutations that update server-side state and are not recommended for data fetching, and that frameworks typically process one action at a time and can't cache the return value. The [`use server` reference](https://react.dev/reference/rsc/use-server) is where that caveat lives.
- Actions are POST requests. They don't get the caching semantics a GET read would, and they are reachable by anyone who can send the same POST, so each read needs its own authorization check inside the function.

## The better pattern

The guide names three alternatives. Pick by where the data is needed.

**1. Fetch in a Server Component.** If the data is needed to render, don't make the client ask for it at all.

```tsx
// app/dashboard/page.tsx
import { getRevenue, getUsers, getErrors } from "@/lib/data";

export default async function Page() {
    const [revenue, users, errors] = await Promise.all([getRevenue(), getUsers(), getErrors()]);
    return <Panel revenue={revenue} users={users} errors={errors} />;
}
```

On the server nothing queues these calls, so `Promise.all` does what it says. Remember that props passed to a Client Component are serialized to the browser, so pass only what the panel renders.

**2. Do the parallel work inside one Server Action.** If the read really is triggered by a user gesture and you want to keep the action model, make one action that fans out on the server and returns a single shaped result.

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

The client now makes one dispatch. The guide notes that the sequential behavior belongs to the client dispatcher and that the server does not queue actions, so this inner `Promise.all` runs in parallel.

**3. Use a Route Handler for non-mutation requests.** For something the client polls, refetches or wants to cache like any HTTP read, the guide points to a Route Handler, which is a plain request outside the action queue. Authenticate inside it too.

## Trade-offs and caveats

- **Option 2 couples the shape.** One batched action means one response shape. If the three panels load and fail independently, you lose per-panel loading and error states. If that matters, use Server Components with separate `Suspense` boundaries, or Route Handlers.
- **Actions that revalidate carry UI.** When an action calls `updateTag`, `revalidatePath`, `refresh`, sets cookies or redirects, its response also carries a re-rendered RSC payload for the current route. That is the reason for the ordering guarantee, and it's why a read-only action that does none of those carries only its return value. Don't add a revalidation call to a read just to "fix" freshness.
- **The queue is per client.** Different users aren't queued behind each other. The cost is the sequence of one user's own actions, which is also why a slow action can delay a later, unrelated one the same user triggers.
- **The guide scopes this to the client dispatcher.** Calling the same async functions from server code, or from inside another action, has no such queue.

## When the original pattern is fine

A single read through an action, triggered by a click and shown right away, is fine. You pay one round trip either way, and keeping the function next to your mutations may be simpler than adding a Route Handler. The pattern only hurts when several calls are expected to overlap, or when you expect the result to be cacheable.

Action-based reads also matter less for pure mutations. For `createPost` or `deletePost`, ordering is a feature: the second action sees a server tree that includes the first one's result.

## Checklist

- Need it to render the page? Fetch in a Server Component and use `Promise.all` there.
- Need it on a gesture with several datasets? Batch into one action, or move to a Route Handler.
- Need several mutations in parallel? Don't. Combine them into one action so the order is yours to define.
- Whatever you pick, authorize inside the function. Render-time gating is not a security boundary.

## Sources

- [Next.js: Server Actions and Mutations](https://nextjs.org/docs/app/guides/server-actions)
- [Next.js: Mutating Data](https://nextjs.org/docs/app/getting-started/mutating-data)
- [React: use server directive](https://react.dev/reference/rsc/use-server)
- [Next.js blog](https://nextjs.org/blog)
- [vuejs/core releases](https://github.com/vuejs/core/releases)
- [Node.js blog](https://nodejs.org/en/blog)
- [Nuxt changelog](https://nuxt.com/changelog)
