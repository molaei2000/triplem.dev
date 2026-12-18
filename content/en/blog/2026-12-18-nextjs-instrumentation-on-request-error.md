---
title: "Capture and Report Server Errors Gracefully with Next.js onRequestError"
description: "Learn how to use Next.js instrumentation and onRequestError to catch and report server-side rendering errors, route failures, and Server Actions."
date: 2026-12-18
cover: /images/blog/2026-12-18-nextjs-instrumentation-on-request-error.svg
tags: [next.js, pro-tip, error-handling, security, performance]
draft: false
---

In production enterprise applications, relying on standard client-side error boundaries is insufficient for diagnosing failures that originate in Server Components, Route Handlers, or Server Actions. When rendering fails on the server, the raw error or its structural metadata must be caught and forwarded to an observability provider reliably. Next.js provides the `instrumentation.js` file convention alongside the `onRequestError` export to intercept these failures cleanly at the application boundary.

### The Problem with Unhandled Server Error Boundaries

Engineers often attempt to handle server-side errors locally within individual layouts or page boundaries. However, React Server Components rendering errors, asynchronous route handler exceptions, and Server Action failures cross different execution contexts. If you attempt to report errors dynamically inside deeply nested React components without structured context, you lose critical metadata such as the router kind, route path, route type (`render`, `route`, `action`, or `proxy`), and whether the request was part of an on-demand or stale revalidation cycle.

Furthermore, when an error is encountered during Server Components rendering, React may process and wrap the original instance, making it difficult to extract error types without checking structural properties like the `digest` property.

### The Improved Pattern

To capture and forward all server errors uniformly, place an `instrumentation.ts` file in the root of your application (or inside your `src` folder if your project is configured with one). By exporting the `onRequestError` function, you gain access to the raw error, read-only request details (`path`, `method`, `headers`), and an execution context object.

Make sure to properly narrow the error type and extract any React error digests before transmitting payloads to your error-tracking service. If you execute asynchronous tasks inside `onRequestError`, you must await them to ensure the server runtime does not drop your reporting payload during abrupt process terminations or stream closures.

```ts filename="instrumentation.ts"
import { type Instrumentation } from 'next'

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context
) => {
  const message = err instanceof Error ? err.message : String(err)
  const digest =
    typeof err === 'object' && err !== null && 'digest' in err
      ? String(err.digest)
      : undefined

  await fetch('https://observability.internal/api/report-error', {
    method: 'POST',
    body: JSON.stringify({
      message,
      digest,
      request: {
        path: request.path,
        method: request.method,
      },
      context: {
        routerKind: context.routerKind,
        routePath: context.routePath,
        routeType: context.routeType,
        renderSource: context.renderSource,
        revalidateReason: context.revalidateReason,
      },
    }),
    headers: {
      'Content-Type': 'application/json',
    },
  })
}
```

### Handling Multi-Runtime Environments

Because Next.js applications frequently target both Node.js and Edge runtimes, global instrumentation files must sometimes branch their logic depending on where execution takes place. You can read `process.env.NEXT_RUNTIME` inside your registration and error handlers to load runtime-specific reporting implementations:

```js filename="instrumentation.js"
export function register() {
  if (process.env.NEXT_RUNTIME === 'edge') {
    return require('./register.edge')
  } else {
    return require('./register.node')
  }
}

export function onRequestError(error, request, context) {
  if (process.env.NEXT_RUNTIME === 'edge') {
    return require('./on-request-error.edge').default(error, request, context)
  } else {
    return require('./on-request-error.node').default(error, request, context)
  }
}
```

### Trade-Offs and Operational Considerations

Using `onRequestError` shifts error reporting logic out of component trees and into a centralized system entry point, which eliminates duplicate reporting code across pages. However, you must account for the following trade-offs:

1. **Network Overhead in Hot Paths**: Because `onRequestError` executes synchronously during failure handling, issuing blocking `fetch` requests inside it can marginally increase the latency of error response delivery to clients. Ensure your metrics collection endpoints are high-performance and resilient.
2. **Runtime Context Differences**: Errors thrown in Edge runtime functions behave differently from those in Node.js processes. Always verify that your third-party telemetry SDKs support the Edge runtime if you target it, or conditionally split your code paths using `process.env.NEXT_RUNTIME`.
3. **Wrapped Error Instances**: The `error` parameter passed to `onRequestError` is typed as `unknown` and may represent a React-processed wrapper rather than your original custom error class. Always inspect the `digest` property to accurately group errors in your monitoring dashboard.

### Sources

- [Next.js Documentation: instrumentation.js](https://nextjs.org/docs/app/api-reference/file-conventions/instrumentation)
