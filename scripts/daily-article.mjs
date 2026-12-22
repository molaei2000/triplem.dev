// @ts-check
/**
 * Daily bilingual blog post generator using the Gemini REST API directly.
 *
 * Fetches real primary sources in Node (GitHub Releases, official feeds, and
 * current Nuxt / Next.js official Markdown docs) so Gemini only makes 3–4 plain
 * `generateContent` calls—zero Search Grounding quota needed, ~1–2 min runtime,
 * and compatible with the Google AI Studio Free Tier.
 *
 * Usage:
 *   GEMINI_API_KEY=... node scripts/daily-article.mjs
 *   node scripts/daily-article.mjs --dry-run
 *
 * Environment variables:
 *   GEMINI_API_KEY   Required unless --dry-run.
 *   GEMINI_MODEL     Optional preferred model id (tried first before fallbacks).
 *   GITHUB_TOKEN     Optional; raises GitHub API rate limit in Actions.
 *   TODAY            Optional YYYY-MM-DD override (defaults to current UTC date).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EN_DIR = join(ROOT, "content", "en", "blog");
const FA_DIR = join(ROOT, "content", "fa", "blog");
const COVER_DIR = join(ROOT, "public", "images", "blog");
const COVER_SCRIPT = join(ROOT, "scripts", "blog-cover.mjs");

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_MODELS = ["gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

/** Primary GitHub repos tracked against INTERESTS.md (highest priority first). */
const TRACKED_REPOS = [
    "nuxt/nuxt",
    "nuxt/content",
    "nitrojs/nitro",
    "vuejs/core",
    "vercel/next.js",
    "facebook/react",
    "vitejs/vite",
    "rolldown/rolldown",
    "microsoft/TypeScript",
    "tailwindlabs/tailwindcss",
    "nodejs/node",
];

const OFFICIAL_FEEDS = [
    "https://nuxt.com/blog/rss.xml",
    "https://blog.vuejs.org/feed.rss",
    "https://nextjs.org/feed.xml",
    "https://web.dev/feed.xml",
];

/** Next.js App Router doc folders in vercel/next.js for verified pro tips. */
const NEXT_DOC_DIRS = [
    "docs/01-app/03-api-reference/04-functions",
    "docs/01-app/03-api-reference/03-file-conventions",
    "docs/01-app/03-api-reference/01-directives",
    "docs/01-app/02-guides",
];

/** Minimum gap between sequential Gemini calls (respects 5 RPM on gemini-4-hydrogen). */
const MIN_CALL_GAP_MS = 12_500;
const REQUEST_TIMEOUT_MS = 120_000;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_RETRIES_PER_MODEL = 2;

let lastCallEndedAt = 0;
let activeModel = "";

// ---------------------------------------------------------------------------------------------
// Helpers

/** @param {number} ms */
function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}

/** @param {string} s */
function hashString(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

/** @returns {Record<string, string>} */
function githubHeaders() {
    /** @type {Record<string, string>} */
    const headers = {
        "user-agent": "triplem-dev-daily-article",
        accept: "application/vnd.github+json",
    };
    const token = (process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? "").trim();
    if (token) headers.authorization = `Bearer ${token}`;
    return headers;
}

/**
 * Reads frontmatter summary from every existing English post.
 * @returns {{
 *   slugs: Set<string>,
 *   posts: { slug: string, title: string, date: string, tags: string[] }[],
 *   tags: string[],
 *   nextProTipFramework: "Nuxt" | "Next.js"
 * }}
 */
function readExistingPosts() {
    const files = existsSync(EN_DIR)
        ? readdirSync(EN_DIR)
              .filter((f) => f.endsWith(".md"))
              .sort()
        : [];
    const slugs = new Set(files.map((f) => f.slice(0, -3)));
    /** @type {{ slug: string, title: string, date: string, tags: string[] }[]} */
    const posts = [];
    /** @type {Map<string, number>} */
    const tagCounts = new Map();

    for (const file of files) {
        const raw = readFileSync(join(EN_DIR, file), "utf8");
        const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
        const title = (fm.match(/^title:\s*(.+)$/m)?.[1] ?? "").trim().replace(/^["']|["']$/g, "");
        const date = (fm.match(/^date:\s*(.+)$/m)?.[1] ?? "").trim();
        const tagsRaw = fm.match(/^tags:\s*\[([^\]]*)\]/m)?.[1] ?? "";
        const tags = tagsRaw
            .split(",")
            .map((t) => t.trim().replace(/^["']|["']$/g, ""))
            .filter(Boolean);
        for (const t of tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
        posts.push({ slug: file.slice(0, -3), title, date, tags });
    }

    const tags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).map(([tag]) => tag);

    // Find the most recent pro-tip post to alternate between Nuxt and Next.js.
    /** @type {"Nuxt" | "Next.js"} */
    let nextProTipFramework = "Nuxt";
    for (let i = posts.length - 1; i >= 0; i--) {
        const p = posts[i];
        if (!p) continue;
        const isProTip = p.tags.includes("pro-tip") || /pro tip/i.test(p.title);
        if (!isProTip) continue;
        const isNext =
            p.tags.some((t) => t.startsWith("next")) ||
            /next\.?js/i.test(p.title) ||
            p.slug.includes("nextjs");
        nextProTipFramework = isNext ? "Nuxt" : "Next.js";
        break;
    }

    return { slugs, posts, tags, nextProTipFramework };
}

/**
 * Distinct blueprint/diagram archetypes rotated by calendar day so consecutive
 * covers never collapse into the same layout.
 */
const COVER_ARCHETYPES = [
    {
        name: "Radial hub / concentric rings",
        guidance:
            "Concentric calibrated rings or broken arcs around a central focal core, with radial spokes/ticks and one gold-highlighted orbit, sector, or core node.",
    },
    {
        name: "Branching tree / dependency DAG",
        guidance:
            "A clean node-and-edge graph (tree or DAG) flowing top-to-bottom or left-to-right with curved Bézier edges, crisp circular/diamond nodes, and one gold critical path.",
    },
    {
        name: "Horizontal timeline / release rail",
        guidance:
            "A precision engineering ruler or horizontal rail spanning the safe area with tick marks, parallel branch tracks diverging/merging, and a gold active milestone.",
    },
    {
        name: "Signal waveform / oscilloscope comparison",
        guidance:
            "A subtle coordinate frame with axes and ticks comparing two clean geometric waveforms, step curves, or bar profiles (before in subtle/muted, improved path or gained margin in gold).",
    },
    {
        name: "Routing switchboard / fan-out pipeline",
        guidance:
            "Parallel horizontal lanes entering a central geometric junction/switch and fanning out to target nodes, with bypassed lanes dashed/muted and the active routed lane in gold.",
    },
    {
        name: "Stacked architectural planes",
        guidance:
            "Three to four tilted parallelogram/isometric layers stacked vertically with vertical alignment pins or drop-lines passing through them and one highlighted gold plane.",
    },
    {
        name: "Structured lattice / matrix grid",
        guidance:
            "A crisp geometric matrix of small tiles or nodes (e.g. 5×3 or 6×4) with selective connecting traces and one gold focal cluster or active cell standing out.",
    },
    {
        name: "Gate / prism filter barrier",
        guidance:
            "Multiple incoming geometric rays or paths meeting a vertical prism, sieve, or shield barrier — rejected/stale paths stopping or turning dashed, the clean/patched stream continuing in gold.",
    },
];

/**
 * Picks today's primary + contrasting alternate visual archetype using the UTC
 * day number so consecutive days are guaranteed different compositions.
 * @param {string} today YYYY-MM-DD
 */
function pickCoverArchetypes(today) {
    const dayIndex = Math.floor(Date.parse(`${today}T00:00:00Z`) / 86_400_000);
    const len = COVER_ARCHETYPES.length;
    const primary = COVER_ARCHETYPES[((dayIndex % len) + len) % len];
    const alternate = COVER_ARCHETYPES[(((dayIndex + 3) % len) + len) % len];
    return { primary: primary ?? COVER_ARCHETYPES[0], alternate: alternate ?? COVER_ARCHETYPES[1] };
}

// ---------------------------------------------------------------------------------------------
// Primary-source research (plain Node fetch; 0 Gemini API calls)

/**
 * Fetches GitHub releases published within the last 72 hours across tracked repos.
 * @param {number} cutoffMs
 * @param {string} coveredText lowercase corpus of existing titles + slugs
 */
async function fetchRecentReleases(cutoffMs, coveredText) {
    const results = await Promise.allSettled(
        TRACKED_REPOS.map(async (repo) => {
            const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=5`, {
                headers: githubHeaders(),
                signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
            });
            if (!res.ok) return [];
            /** @type {any[]} */
            const releases = await res.json();
            if (!Array.isArray(releases)) return [];
            return releases
                .filter((r) => {
                    if (!r || r.draft) return false;
                    const tag = String(r.tag_name ?? "");
                    if (/canary|nightly|alpha|insiders|experimental/i.test(tag)) return false;
                    const ts = Date.parse(r.published_at ?? r.created_at ?? "");
                    if (!Number.isFinite(ts) || ts < cutoffMs) return false;
                    const cleanTag = tag.replace(/^v/i, "").toLowerCase();
                    const repoShort = repo.split("/")[1]?.toLowerCase() ?? "";
                    if (
                        cleanTag &&
                        coveredText.includes(repoShort) &&
                        coveredText.includes(cleanTag)
                    ) {
                        return false;
                    }
                    return true;
                })
                .map((r) => ({
                    source: `GitHub Release (${repo})`,
                    title: `${repo} ${r.name || r.tag_name}`,
                    date: String(r.published_at ?? r.created_at ?? "").slice(0, 10),
                    url: String(r.html_url ?? ""),
                    body: String(r.body ?? "")
                        .trim()
                        .slice(0, 4500),
                }));
        }),
    );

    return results
        .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 4);
}

/** @param {string} xml */
function decodeXml(xml) {
    return xml
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
        .replace(/<[^>]+>/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, " ")
        .trim();
}

/**
 * Fetches official RSS/Atom feeds and keeps entries from the last 72 hours.
 * @param {number} cutoffMs
 * @param {string} coveredText
 */
async function fetchRecentFeedItems(cutoffMs, coveredText) {
    const results = await Promise.allSettled(
        OFFICIAL_FEEDS.map(async (feedUrl) => {
            const res = await fetch(feedUrl, {
                headers: { "user-agent": "triplem-dev-daily-article" },
                signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
            });
            if (!res.ok) return [];
            const xml = await res.text();
            const blocks = [
                ...xml.matchAll(/<item\b[\s\S]*?<\/item>|<entry\b[\s\S]*?<\/entry>/gi),
            ].map((m) => m[0]);

            /** @type {{ source: string, title: string, date: string, url: string, body: string }[]} */
            const items = [];
            for (const block of blocks.slice(0, 8)) {
                const title = decodeXml(
                    block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "",
                );
                const dateRaw = decodeXml(
                    block.match(
                        /<(?:pubDate|published|updated)\b[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated)>/i,
                    )?.[1] ?? "",
                );
                const link =
                    block.match(/<link\b[^>]*href=["']([^"']+)["']/i)?.[1] ??
                    decodeXml(block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i)?.[1] ?? "");
                const summary = decodeXml(
                    block.match(
                        /<(?:description|summary|content)\b[^>]*>([\s\S]*?)<\/(?:description|summary|content)>/i,
                    )?.[1] ?? "",
                );
                const ts = Date.parse(dateRaw);
                if (!title || !link || !Number.isFinite(ts) || ts < cutoffMs) continue;
                if (coveredText.includes(title.toLowerCase().slice(0, 32))) continue;
                items.push({
                    source: `Official Feed (${new URL(feedUrl).hostname})`,
                    title,
                    date: new Date(ts).toISOString().slice(0, 10),
                    url: link,
                    body: summary.slice(0, 2000),
                });
            }
            return items;
        }),
    );

    return results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])).slice(0, 4);
}

/**
 * Picks and fetches one fresh official Nuxt 4 Markdown doc page from nuxt.com/llms.txt.
 * @param {string} today
 * @param {string} coveredText
 */
async function fetchNuxtProTipDoc(today, coveredText) {
    const res = await fetch("https://nuxt.com/llms.txt", {
        headers: { "user-agent": "triplem-dev-daily-article" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const text = await res.text();
    const entries = [
        ...text.matchAll(
            /-\s+\[([^\]]+)\]\((https:\/\/nuxt\.com\/raw\/docs\/4\.x\/(api|guide)\/[^)]+\.md)\)(?::\s*(.*))?/g,
        ),
    ].map((m) => ({
        title: m[1] ?? "",
        rawUrl: m[2] ?? "",
        canonicalUrl: (m[2] ?? "").replace("/raw/", "/").replace(/\.md$/, ""),
        summary: (m[4] ?? "").trim(),
    }));

    const candidates = entries.filter((e) => {
        const stem = (e.canonicalUrl.split("/").pop() ?? "").toLowerCase();
        if (!stem || stem === "index" || stem === "installation" || stem === "introduction") {
            return false;
        }
        return !coveredText.includes(stem.replace(/-/g, " ")) && !coveredText.includes(stem);
    });

    const pool = candidates.length ? candidates : entries;
    if (!pool.length) return null;
    const picked = pool[hashString(`${today}:nuxt`) % pool.length];
    if (!picked) return null;

    const docRes = await fetch(picked.rawUrl, {
        headers: { "user-agent": "triplem-dev-daily-article" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!docRes.ok) return null;
    const body = (await docRes.text()).trim().slice(0, 14_000);
    return {
        framework: "Nuxt",
        title: picked.title,
        url: picked.canonicalUrl,
        body,
    };
}

/**
 * Picks and fetches one fresh official Next.js App Router doc page from vercel/next.js on GitHub.
 * @param {string} today
 * @param {string} coveredText
 */
async function fetchNextProTipDoc(today, coveredText) {
    const lists = await Promise.allSettled(
        NEXT_DOC_DIRS.map(async (dir) => {
            const res = await fetch(`https://api.github.com/repos/vercel/next.js/contents/${dir}`, {
                headers: githubHeaders(),
                signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
            });
            if (!res.ok) return [];
            /** @type {any[]} */
            const items = await res.json();
            if (!Array.isArray(items)) return [];
            return items
                .filter(
                    (it) =>
                        it.type === "file" &&
                        typeof it.name === "string" &&
                        it.name.endsWith(".mdx") &&
                        it.name !== "index.mdx" &&
                        typeof it.download_url === "string",
                )
                .map((it) => {
                    const cleanPath = String(it.path)
                        .replace(/^docs\//, "")
                        .replace(/\.mdx$/, "")
                        .split("/")
                        .map((seg) => seg.replace(/^\d+-/, ""))
                        .join("/");
                    return {
                        name: it.name.replace(/\.mdx$/, ""),
                        downloadUrl: String(it.download_url),
                        canonicalUrl: `https://nextjs.org/docs/${cleanPath}`,
                    };
                });
        }),
    );

    const all = lists.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
    const candidates = all.filter((e) => {
        const stem = e.name.toLowerCase();
        const kebab = stem.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
        return !coveredText.includes(stem) && !coveredText.includes(kebab);
    });

    const pool = candidates.length ? candidates : all;
    if (!pool.length) return null;
    const picked = pool[hashString(`${today}:nextjs`) % pool.length];
    if (!picked) return null;

    const docRes = await fetch(picked.downloadUrl, {
        headers: { "user-agent": "triplem-dev-daily-article" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!docRes.ok) return null;
    const body = (await docRes.text()).trim().slice(0, 14_000);
    return {
        framework: "Next.js",
        title: picked.name,
        url: picked.canonicalUrl,
        body,
    };
}

/**
 * Gathers live primary-source news (last 72h) and a verified pro-tip doc fallback.
 * @param {string} today
 * @param {"Nuxt" | "Next.js"} nextProTipFramework
 * @param {{ slug: string, title: string }[]} existingPosts
 */
async function gatherPrimarySources(today, nextProTipFramework, existingPosts) {
    const todayEndMs = Date.parse(`${today}T23:59:59Z`);
    const cutoffMs = (Number.isFinite(todayEndMs) ? todayEndMs : Date.now()) - 72 * 60 * 60 * 1000;
    const coveredText = existingPosts
        .map((p) => `${p.slug} ${p.title}`)
        .join("\n")
        .toLowerCase();

    const [releases, feedItems, proTipDoc] = await Promise.all([
        fetchRecentReleases(cutoffMs, coveredText),
        fetchRecentFeedItems(cutoffMs, coveredText),
        nextProTipFramework === "Nuxt"
            ? fetchNuxtProTipDoc(today, coveredText).catch(() => null)
            : fetchNextProTipDoc(today, coveredText).catch(() => null),
    ]);

    return { news: [...releases, ...feedItems], proTipDoc };
}

// ---------------------------------------------------------------------------------------------
// Gemini REST API client (standard generateContent, no grounding quota required)

/** @returns {string[]} */
function modelChain() {
    const preferred = (process.env.GEMINI_MODEL ?? "").trim();
    const list = preferred ? [preferred, ...DEFAULT_MODELS] : [...DEFAULT_MODELS];
    return [...new Set(list)];
}

/**
 * Extracts a concise, informative error summary from a Gemini API JSON error body.
 * @param {string} raw
 */
function formatApiError(raw) {
    try {
        /** @type {any} */
        const parsed = JSON.parse(raw);
        const err = parsed?.error;
        if (err) {
            const msg = String(err.message ?? "")
                .replace(/\s+/g, " ")
                .trim();
            const violations = (err.details ?? [])
                .flatMap((/** @type {any} */ d) => d?.violations ?? [])
                .map(
                    (/** @type {any} */ v) =>
                        `${v.quotaMetric ?? "quota"} (limit: ${v.quotaValue ?? "?"})`,
                );
            const extra = violations.length ? ` [${violations.join("; ")}]` : "";
            return `${msg.slice(0, 400)}${extra}`;
        }
    } catch {
        // Not JSON; fall back to raw snippet.
    }
    return raw.slice(0, 500).replace(/\s+/g, " ");
}

/**
 * Calls Gemini `generateContent` with short retries and automatic model fallback.
 * @param {{
 *   label: string,
 *   parts: Record<string, unknown>[],
 *   temperature?: number,
 *   maxOutputTokens?: number
 * }} opts
 * @returns {Promise<{ text: string, model: string }>}
 */
async function callGemini(opts) {
    const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
    if (!apiKey) throw new Error("GEMINI_API_KEY is not set.");

    const chain = activeModel
        ? [activeModel, ...modelChain().filter((m) => m !== activeModel)]
        : modelChain();

    /** @type {string[]} */
    const failures = [];

    for (const model of chain) {
        for (let attempt = 1; attempt <= MAX_RETRIES_PER_MODEL + 1; attempt++) {
            const sinceLast = Date.now() - lastCallEndedAt;
            if (lastCallEndedAt > 0 && sinceLast < MIN_CALL_GAP_MS) {
                await sleep(MIN_CALL_GAP_MS - sinceLast);
            }

            const body = {
                contents: [{ role: "user", parts: opts.parts }],
                generationConfig: {
                    temperature: opts.temperature ?? 0.4,
                    maxOutputTokens: opts.maxOutputTokens ?? 8192,
                },
            };

            console.log(
                `[${opts.label}] Calling ${model} (attempt ${attempt}/${MAX_RETRIES_PER_MODEL + 1})...`,
            );

            try {
                const res = await fetch(
                    `${API_BASE}/${encodeURIComponent(model)}:generateContent`,
                    {
                        method: "POST",
                        headers: {
                            "content-type": "application/json",
                            "x-goog-api-key": apiKey,
                        },
                        body: JSON.stringify(body),
                        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
                    },
                );
                lastCallEndedAt = Date.now();

                if (!res.ok) {
                    const errText = await res.text();
                    const summary = formatApiError(errText);
                    const zeroQuota = res.status === 429 && /limit:\s*0\b/i.test(errText);
                    if (res.status === 404 || zeroQuota || res.status === 400) {
                        const msg = `${model} -> HTTP ${res.status}: ${summary}`;
                        console.warn(`[${opts.label}] Skipping ${msg}`);
                        failures.push(msg);
                        break;
                    }

                    const retryable = res.status === 429 || res.status >= 500;
                    if (retryable && attempt <= MAX_RETRIES_PER_MODEL) {
                        const waitMs = attempt * 6_000;
                        console.warn(
                            `[${opts.label}] ${model} HTTP ${res.status}; retrying in ${waitMs / 1000}s...`,
                        );
                        await sleep(waitMs);
                        continue;
                    }

                    const msg = `${model} -> HTTP ${res.status}: ${summary}`;
                    console.warn(`[${opts.label}] Failed ${msg}`);
                    failures.push(msg);
                    break;
                }

                /** @type {any} */
                const data = await res.json();
                const candidate = data?.candidates?.[0];
                const text = (candidate?.content?.parts ?? [])
                    .map((/** @type {{ text?: string }} */ p) => p.text ?? "")
                    .join("")
                    .trim();

                if (!text) {
                    const reason = candidate?.finishReason ?? "empty response";
                    const msg = `${model} -> empty candidate (${reason})`;
                    console.warn(`[${opts.label}] ${msg}`);
                    failures.push(msg);
                    break;
                }

                activeModel = model;
                console.log(`[${opts.label}] OK via ${model} (${text.length} chars).`);
                return { text, model };
            } catch (error) {
                lastCallEndedAt = Date.now();
                const msg = error instanceof Error ? error.message : String(error);
                if (attempt <= MAX_RETRIES_PER_MODEL) {
                    const waitMs = attempt * 6_000;
                    console.warn(
                        `[${opts.label}] ${model} network error (${msg}); retrying in ${waitMs / 1000}s...`,
                    );
                    await sleep(waitMs);
                    continue;
                }
                failures.push(`${model} -> ${msg}`);
                break;
            }
        }
    }

    throw new Error(
        `All Gemini models failed for "${opts.label}":\n  - ${failures.join("\n  - ")}`,
    );
}

// ---------------------------------------------------------------------------------------------
// Parsing & normalization

/** @param {string} raw */
function stripOuterFence(raw) {
    const trimmed = raw.trim();
    const m = trimmed.match(/^```(?:markdown|md|yaml|svg|xml)?\r?\n([\s\S]*?)\r?\n```$/i);
    return m?.[1]?.trim() ?? trimmed;
}

/**
 * Extracts `TOPIC: <kebab-slug>` and the markdown post from Call 1's output.
 * @param {string} raw
 * @param {string} today
 * @param {Set<string>} existingSlugs
 */
function parseEnglishPost(raw, today, existingSlugs) {
    const cleaned = stripOuterFence(raw);
    const topicLine = cleaned.match(/^TOPIC:\s*([a-z0-9-]+)\s*$/im);
    const mdStart = cleaned.indexOf("---");
    if (mdStart === -1) {
        throw new Error("English post output is missing YAML frontmatter (`---`).");
    }
    let markdown = stripOuterFence(cleaned.slice(mdStart));

    let topic = (topicLine?.[1] ?? "").toLowerCase();
    if (topic.startsWith(`${today}-`)) topic = topic.slice(today.length + 1);
    topic = topic
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60);

    if (!topic) {
        const title = (markdown.match(/^title:\s*(.+)$/m)?.[1] ?? "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
        topic = title.split("-").slice(0, 5).join("-") || "daily-update";
    }

    let slug = `${today}-${topic}`;
    let suffix = 2;
    while (existingSlugs.has(slug)) {
        slug = `${today}-${topic}-${suffix++}`;
    }

    markdown = normalizePostFrontmatter(markdown, { slug, today });
    return { slug, markdown };
}

/**
 * Ensures required frontmatter fields match `content.config.ts` and strips `minutes`.
 * @param {string} raw
 * @param {{ slug: string, today: string, tags?: string[] }} meta
 */
function normalizePostFrontmatter(raw, meta) {
    const text = stripOuterFence(raw);
    const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!fmMatch) {
        throw new Error("Post is missing valid `---` YAML frontmatter block.");
    }
    const fmRaw = fmMatch[1] ?? "";
    const body = (fmMatch[2] ?? "").trim();

    const titleRaw = fmRaw.match(/^title:\s*(.+)$/m)?.[1]?.trim();
    const descRaw = fmRaw.match(/^description:\s*(.+)$/m)?.[1]?.trim();
    if (!titleRaw || !descRaw) {
        throw new Error("Post frontmatter is missing `title` or `description`.");
    }

    const quote = (/** @type {string} */ value) => {
        const unquoted = value
            .replace(/^["']|["']$/g, "")
            .replace(/\\"/g, '"')
            .replace(/"/g, '\\"');
        return `"${unquoted}"`;
    };

    /** @type {string[]} */
    let tags = meta.tags ?? [];
    if (!tags.length) {
        const tagsInline = fmRaw.match(/^tags:\s*\[([^\]]*)\]/m)?.[1] ?? "";
        tags = tagsInline
            .split(",")
            .map((t) =>
                t
                    .trim()
                    .replace(/^["']|["']$/g, "")
                    .toLowerCase(),
            )
            .filter(Boolean);
        if (!tags.length) {
            const block = fmRaw.match(/^tags:\s*\r?\n((?:\s*-\s*.+\r?\n?)+)/m)?.[1] ?? "";
            tags = block
                .split(/\r?\n/)
                .map((l) =>
                    l
                        .replace(/^\s*-\s*/, "")
                        .trim()
                        .replace(/^["']|["']$/g, "")
                        .toLowerCase(),
                )
                .filter(Boolean);
        }
    }

    const frontmatter = [
        "---",
        `title: ${quote(titleRaw)}`,
        `description: ${quote(descRaw)}`,
        `date: ${meta.today}`,
        `cover: /images/blog/${meta.slug}.svg`,
        `tags: [${tags.join(", ")}]`,
        "draft: false",
        "---",
    ].join("\n");

    const cleanBody = body.replace(/^#\s+[^\r\n]+\r?\n+/, "").trim();
    return `${frontmatter}\n\n${cleanBody}\n`;
}

/** @param {string} markdown */
function extractTags(markdown) {
    const m = markdown.match(/^tags:\s*\[([^\]]*)\]/m)?.[1] ?? "";
    return m
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
}

/** @param {string} raw */
function extractSvg(raw) {
    const cleaned = stripOuterFence(raw);
    const m = cleaned.match(/<svg\b[\s\S]*<\/svg>/i);
    return m?.[0]?.trim() ?? "";
}

/**
 * Runs `scripts/blog-cover.mjs <cmd> <slug>` and returns `{ ok, output }`.
 * @param {"check" | "build" | "ensure"} cmd
 * @param {string} slug
 */
function runCoverScript(cmd, slug) {
    try {
        const out = execFileSync(process.execPath, [COVER_SCRIPT, cmd, slug], {
            cwd: ROOT,
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"],
        });
        return { ok: true, output: out.trim() };
    } catch (error) {
        const e = /** @type {{ stdout?: string, stderr?: string, message?: string }} */ (error);
        const output = [e.stdout, e.stderr, e.message].filter(Boolean).join("\n").trim();
        return { ok: false, output };
    }
}

// ---------------------------------------------------------------------------------------------
// Main pipeline

async function main() {
    const dryRun = process.argv.includes("--dry-run");
    const skipEnsure = process.argv.includes("--skip-ensure");
    const today = (process.env.TODAY ?? new Date().toISOString().slice(0, 10)).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) {
        throw new Error(`Invalid TODAY value "${today}" (expected YYYY-MM-DD).`);
    }

    const interests = readFileSync(join(ROOT, "INTERESTS.md"), "utf8").trim();
    const contentConfig = readFileSync(join(ROOT, "content.config.ts"), "utf8").trim();
    const coverSpec = readFileSync(join(ROOT, ".github", "blog-cover.md"), "utf8").trim();
    const { slugs, posts, tags, nextProTipFramework } = readExistingPosts();
    const coverArchetypes = pickCoverArchetypes(today);

    console.log(
        `[daily-article] date=${today} existingPosts=${posts.length} nextProTip=${nextProTipFramework} coverStyle="${coverArchetypes.primary?.name}" models=${modelChain().join(" -> ")}`,
    );

    const { news, proTipDoc } = await gatherPrimarySources(today, nextProTipFramework, posts);
    console.log(
        `[research] found ${news.length} recent primary item(s); proTipDoc=${proTipDoc ? `${proTipDoc.framework} (${proTipDoc.url})` : "none"}`,
    );

    if (dryRun) {
        for (const n of news) console.log(`  - [news] ${n.date} ${n.title} (${n.url})`);
        console.log("[daily-article] Dry run OK (no Gemini API calls made).");
        return;
    }

    if (!news.length && !proTipDoc) {
        throw new Error("Could not fetch any primary news sources or official docs.");
    }

    const recentList = posts
        .slice(-30)
        .map((p) => `- ${p.date} | ${p.slug} | ${p.title} | [${p.tags.join(", ")}]`)
        .join("\n");

    const newsBlock = news.length
        ? news
              .map(
                  (n, i) =>
                      `### News candidate ${i + 1}: ${n.title}\n- Source: ${n.source}\n- Date: ${n.date}\n- URL: ${n.url}\n\n${n.body}`,
              )
              .join("\n\n---\n\n")
        : "(No substantive primary releases or feed posts found in the last 72 hours.)";

    const proTipBlock = proTipDoc
        ? `### Official ${proTipDoc.framework} doc candidate: ${proTipDoc.title}\n- URL: ${proTipDoc.url}\n\n${proTipDoc.body}`
        : "(No pro-tip doc fetched.)";

    // -----------------------------------------------------------------------------------------
    // Step 1: Write the English post grounded strictly in the fetched primary sources
    const enPrompt = `Today is ${today}. You are writing today's post for a bilingual Nuxt Content blog aimed at a senior front-end engineer.

## Interests
${interests}

## Content schema (content.config.ts)
\`\`\`ts
${contentConfig}
\`\`\`

## Existing posts (do NOT repeat any topic, announcement, or tip already covered)
${recentList}

## Existing tags (reuse these where they fit instead of inventing near-duplicates)
${tags.join(", ")}

## Primary sources fetched live today (use ONLY facts, versions, APIs, and URLs present below)

### Part A — Last 72 hours news candidates
${newsBlock}

### Part B — Official ${nextProTipFramework} doc candidate (for Pro Tip)
${proTipBlock}

## Task
1. Choose ONE post type from the verified material above:
   a) **News**: pick the most substantive development from Part A (if Part A has a genuinely meaningful release/change—not trivial chore-only patches).
   b) **Pro tip**: if Part A is empty or only minor noise, write ONE practical **${nextProTipFramework}** pro tip based strictly on Part B. Mark it with the tag \`pro-tip\`.
2. Pick a short, descriptive kebab-case English topic (without the date prefix).

## Output format
Return ONLY the following — no preamble, no closing commentary:

TOPIC: <kebab-case-topic>
---
title: "<title>"
description: "<150-160 characters, written for search results>"
date: ${today}
cover: /images/blog/${today}-<kebab-case-topic>.svg
tags: [<lowercase-kebab-tags>]
draft: false
---

<body: 800-1200 words, NO H1 heading because the title comes from frontmatter. Cover what changed or what the tip is, why it matters, concrete code examples, and trade-offs/caveats. Link the source URL(s) inline and end with a "## Sources" section listing the exact URL(s) from the primary sources above.>

## Strict rules
- Never set the \`minutes\` field (a build hook computes it).
- Every factual claim, version number, API signature, option, and URL MUST come directly from the primary sources above. Never invent anything.
- Summarize in your own words; do not copy passages verbatim.`;

    const enResult = await callGemini({
        label: "1/3 English post",
        parts: [{ text: enPrompt }],
        temperature: 0.4,
        maxOutputTokens: 8192,
    });

    const { slug, markdown: enMarkdown } = parseEnglishPost(enResult.text, today, slugs);
    const enTags = extractTags(enMarkdown);
    const enPath = join(EN_DIR, `${slug}.md`);
    writeFileSync(enPath, enMarkdown);
    console.log(`[1/3 English post] Wrote content/en/blog/${slug}.md`);

    // -----------------------------------------------------------------------------------------
    // Step 2: Faithful Persian translation
    const faPrompt = `Translate the following English technical blog post into natural, accurate Persian (Farsi) for senior front-end engineers.

## Rules
- Output ONLY the complete Markdown file (YAML frontmatter + body), no extra commentary.
- Translate \`title\`, \`description\`, and all Markdown headings (\`## Sources\` becomes \`## منابع\`).
- Keep the exact same \`date\`, \`cover\`, \`tags\`, and \`draft\` values.
- Never add a \`minutes\` field and never add an H1 heading.
- Keep all code blocks, code identifiers, API names, file paths, CLI commands, package names, and URLs in English.

## English post
${enMarkdown}`;

    const faResult = await callGemini({
        label: "2/3 Persian post",
        parts: [{ text: faPrompt }],
        temperature: 0.25,
        maxOutputTokens: 8192,
    });

    const faMarkdown = normalizePostFrontmatter(faResult.text, {
        slug,
        today,
        tags: enTags,
    });
    const faPath = join(FA_DIR, `${slug}.md`);
    writeFileSync(faPath, faMarkdown);
    console.log(`[2/3 Persian post] Wrote content/fa/blog/${slug}.md`);

    // -----------------------------------------------------------------------------------------
    // Step 3: Draw & validate the SVG cover (with at most 1 repair + 1 visual review)
    const title = enMarkdown.match(/^title:\s*"(.+)"$/m)?.[1] ?? slug;
    const description = enMarkdown.match(/^description:\s*"(.+)"$/m)?.[1] ?? "";
    const headings = [...enMarkdown.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1]).join(" · ");

    const coverPrompt = `Draw a bespoke, original SVG cover for this technical blog post following the spec below EXACTLY.

## Spec (.github/blog-cover.md)
${coverSpec}

## Required visual composition (pick ONE of these two — whichever expresses this article's idea best)
1. **${coverArchetypes.primary?.name}**: ${coverArchetypes.primary?.guidance}
2. **${coverArchetypes.alternate?.name}**: ${coverArchetypes.alternate?.guidance}

## Originality & geometry rules
- Do NOT draw two generic browser/app windows side by side with three title-bar dots and stacked rounded cards.
- Build a genuinely distinct engineering diagram whose geometry visually encodes THIS specific article's concept.
- Use clean, valid SVG attributes (\`<path d="M... L...">\`, \`<line>\`, \`<rect>\`, \`<circle>\`, \`<polygon>\`, \`<polyline>\`, \`<ellipse>\`) — never mix \`y="..."\` onto a \`<path>\`.
- Keep the background grid optional and subtle (dot pattern, ruler ticks, or hairline axes—vary it rather than repeating the exact same 40×40 box grid every time).

## This article
- Slug: ${slug}
- Title: ${title}
- Description: ${description}
- Sections: ${headings}

## Output
Return ONLY the raw \`<svg ...>...</svg>\` markup (no markdown explanation). One clear conceptual diagram from THIS article, drawn cleanly inside x 120–1080 and y 90–540, using ONLY the 6 dark-palette hex colours and allowed SVG elements, zero \`<text>\` elements, zero \`style\`/\`class\` attributes.`;

    const coverResult = await callGemini({
        label: "3/3 Cover SVG",
        parts: [{ text: coverPrompt }],
        temperature: 0.75,
        maxOutputTokens: 4096,
    });

    const svgPath = join(COVER_DIR, `${slug}.svg`);
    let svg = extractSvg(coverResult.text);
    if (svg) writeFileSync(svgPath, `${svg}\n`);

    let check = svg ? runCoverScript("check", slug) : { ok: false, output: "No <svg> returned." };
    if (!check.ok) {
        console.warn(`[3/3 Cover SVG] Validation failed:\n${check.output}`);
        const repairResult = await callGemini({
            label: "3b/3 Cover repair",
            parts: [
                {
                    text: `Fix every validation error in this SVG cover while keeping the design clear and faithful to .github/blog-cover.md.

## Validation errors
${check.output}

## Current SVG
${svg || "(missing)"}

Return ONLY the fixed \`<svg ...>...</svg>\` markup.`,
                },
            ],
            temperature: 0.2,
            maxOutputTokens: 4096,
        });
        svg = extractSvg(repairResult.text);
        if (svg) {
            writeFileSync(svgPath, `${svg}\n`);
            check = runCoverScript("check", slug);
        }
    }

    if (check.ok) {
        const built = runCoverScript("build", slug);
        const pngPath = join(COVER_DIR, `${slug}.png`);
        if (built.ok && existsSync(pngPath)) {
            const pngBase64 = readFileSync(pngPath).toString("base64");
            try {
                const reviewResult = await callGemini({
                    label: "4/4 Cover review",
                    parts: [
                        {
                            inline_data: {
                                mime_type: "image/png",
                                data: pngBase64,
                            },
                        },
                        {
                            text: `Review this rendered Open Graph cover for the article "${title}" against .github/blog-cover.md:
1. Is the subject obvious at a glance and readable at 280px wide?
2. Is everything cleanly inside the safe area (no clipping or crowding the corner crop marks / bottom-right /// mark)?
3. Is gold (#c8a45c) used purposefully on the key point of the article?
4. Is the composition visually distinctive (NOT a generic pair of browser windows with 3 dots and stacked cards) and free of broken/missing paths?

If all four answers are YES, reply with ONLY: OK
Otherwise return ONLY a revised, strictly valid \`<svg ...>...</svg>\` (same 6 dark-palette hex colours, no <text>, no style/class attributes).

Current SVG:
${svg}`,
                        },
                    ],
                    temperature: 0.3,
                    maxOutputTokens: 4096,
                });

                const revised = extractSvg(reviewResult.text);
                if (revised && !/^OK\b/i.test(reviewResult.text.trim())) {
                    const prevSvg = svg;
                    writeFileSync(svgPath, `${revised}\n`);
                    const recheck = runCoverScript("check", slug);
                    if (recheck.ok) {
                        console.log("[4/4 Cover review] Applied revised cover.");
                    } else {
                        console.warn(
                            `[4/4 Cover review] Revised SVG invalid (${recheck.output}); keeping previous valid cover.`,
                        );
                        writeFileSync(svgPath, `${prevSvg}\n`);
                    }
                } else {
                    console.log("[4/4 Cover review] Cover approved.");
                }
            } catch (error) {
                console.warn(
                    `[4/4 Cover review] Skipped optional visual review: ${error instanceof Error ? error.message : error}`,
                );
            }
        }
    }

    if (!skipEnsure) {
        const ensured = runCoverScript("ensure", slug);
        console.log(`[ensure] ${ensured.output || "done"}`);
        if (!ensured.ok) {
            throw new Error(`blog-cover.mjs ensure failed:\n${ensured.output}`);
        }
    }

    console.log(`[daily-article] Finished ${slug}.`);
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
});
