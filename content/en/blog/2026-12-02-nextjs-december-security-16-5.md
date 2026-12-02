---
title: "Next.js December 15 security release will land on 16.5.x: plan the minor upgrade now"
description: "Next.js pre-announced ten fixes for December 15 and said the patch ships on the 16.5.x line. What that means for 16.4 and 15.5 apps, and how to prepare this week."
date: 2026-12-02
cover: /images/blog/2026-12-02-nextjs-december-security-16-5.svg
tags: [next.js, security]
draft: false
---

On December 1 the Next.js team published [an advance notice](https://nextjs.org/blog/upcoming-nextjs-security-release-december-2026) for a scheduled security release on **Tuesday, December 15, 2026**. The notice has no CVE details yet. It does contain one detail that changes how you should plan: the patch will ship on the **16.5.x** line, not as a patch to the minor you are probably running today.

## What was announced

The December 15 release will cover:

- eight **high**, one **medium** and one **low** severity vulnerabilities in Next.js;
- one additional **medium** severity vulnerability in Vercel's Next.js integration, released in coordination.

Full advisories (impact, affected versions, upgrade instructions) will be published with the release, not before. The notice also says Next.js 16.5.0 is expected on Wednesday, December 2, and that because of this the security patch lands on 16.5.x, consistent with the team's established process. Since some teams need time to test a minor upgrade, the team is giving two weeks of notice instead of the usual one.

That last point is the interesting part. In the [post that formalised the security program](https://nextjs.org/blog/next-security-release-program) in July, the team said it would publish advance notice roughly once a month, with the expected timeline and the highest anticipated severity. The July notice named the lines that would get patches (16.2 and 15.5). The December notice does not list lines at all; it only says the patch will be on 16.5.x. I would not assume a 15.5 backport from this text. The notice neither promises nor excludes one, so wait for the advisories.

## What the registry says about 16.5.0

At the time of writing, the [Next.js releases page](https://github.com/vercel/next.js/releases) lists only pre-releases for the new line: `v16.5.0-rc.4` and `v16.5.0-canary.77`, both dated December 1, with earlier RCs from November 28 and 30. I did not find a stable 16.5.0 there. The notice says the stable release is expected today, so treat the version as "imminent", not "available", until you can install it.

I am deliberately not summarising the release candidates as features. The notes I read are a mix of backports, Turbopack changes, adapter fixes and tooling, and RC contents can change before stable. Read the 16.5.0 release post when it appears.

## Why the minor bump matters

Under the [support policy](https://nextjs.org/support-policy), 16.x is Active LTS and receives new features, bug fixes and security patches as part of its regular releases. A minor bump on an Active LTS line is the normal vehicle for a patch. Past security posts in this blog named patch-level targets such as 16.3.8; this one will not, because the target minor has not shipped yet.

The practical consequence: if you pin `~16.4.x` (tilde range) or an exact version, a plain `npm update` will not take you to the fix. You need to change the range and run your test suite against a new minor.

```jsonc
// package.json
{
    "dependencies": {
        // before: stays on 16.4.x forever
        "next": "~16.4.0",
        // after: accepts the 16.5 line
        "next": "~16.5.0",
    },
}
```

Pinned-minor strategies are reasonable for production apps, but they move the cost of a security release from "bump a patch" to "validate a minor". Two weeks of notice is exactly the budget for that validation.

## What to do before December 15

1. **Find out where you are.** List every deployed app and its `next` version. Monorepos with several apps often drift across minors.
2. **Upgrade to 16.5.0 once stable, ahead of the security date.** Validate the minor on its own, so that on December 15 the diff you apply is a small patch bump and any regression is attributable to a single change.
3. **Check your range policy.** If your lockfile, Renovate/Dependabot rules or Dockerfile pin a minor, decide now whether the security patch is allowed to cross it.
4. **Plan the rollout window.** The post says the notice period lets the team coordinate with hosting providers and other platform partners on mitigations such as firewall rules. That is context from the July program post. It describes a stopgap for unpatched apps, not a substitute for upgrading.
5. **Watch for the advisories.** The pre-announcement gives severity counts only, so you can't yet tell which features are exposed. Last time, for example, exposure depended on settings like image `remotePatterns` or Cache Components, and I expect a similar triage once details land.

A quick audit script helps in a monorepo:

```bash
# print the resolved next version for every workspace package
pnpm -r exec node -p "require('next/package.json').version" 2>/dev/null
```

## If you are still on 15.x

The support policy lists 15.x as **Maintenance LTS**, receiving only critical bug fixes and essential security updates. Its original end date was October 21, 2026, but the policy page now says security releases for 15.x continue through **January 31, 2027**. It also states that Maintenance LTS security updates land as semver-minor releases even when they include breaking changes.

So 15.x is covered for now, but with a visible end date about six weeks after this release. If you were planning to stay on 15.5 for another quarter, December is a reasonable moment to put the move to 16.x on the calendar rather than treating the extension as open-ended. Versions 14.x and earlier are listed as end of life.

## Trade-offs and caveats

- **Little is known.** Ten vulnerabilities and their severities are all that has been published. Which features they touch, and which lines are patched besides 16.5.x, will only be clear on December 15.
- **Early upgrade has a cost.** Moving to a brand-new minor on its release day carries its own risk. The trade is between that risk and having no time to test on December 15. For apps with thorough E2E coverage, early is the better bet; for apps with thin coverage, upgrade a preview environment first.
- **Scheduled release does not mean no ad-hoc patches.** The July post says urgent or actively exploited issues still get ad-hoc releases, announced on the same blog.
- **Dates can move.** The July release was shifted by one day after the announcement, per a note on that post. Check the blog before you schedule a freeze.

## Sources

- [Upcoming Next.js December Security Release](https://nextjs.org/blog/upcoming-nextjs-security-release-december-2026)
- [Next.js Security Release and Our Next Patch Release](https://nextjs.org/blog/next-security-release-program)
- [Next.js releases on GitHub](https://github.com/vercel/next.js/releases)
- [Next.js support policy](https://nextjs.org/support-policy)
- [Next.js blog index](https://nextjs.org/blog)
