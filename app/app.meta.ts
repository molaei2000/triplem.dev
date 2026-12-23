const meta = {
    id: "triplem",
    name: "triplem.dev",
    description:
        "Mohammad Mahdi Molaei — senior software engineer building scalable full-stack web applications with Vue, Nuxt, React, Next.js, Node.js, Express and NestJS.",
    siteUrl: "https://triplem.dev",
    author: {
        name: "Mohammad Mahdi Molaei",
        url: "https://triplem.dev",
        image: "https://avatars.githubusercontent.com/u/56272245?v=4",
        email: "mahdi.molaei2000@gmail.com",
        description:
            "Senior software engineer. I build scalable web applications from pixels to APIs.",
        jobTitle: "Senior Software Engineer",
    },
    social: {
        github: "https://github.com/molaei2000",
        linkedin: "https://www.linkedin.com/in/mohammad-mahdi-molaei/",
        telegram: "https://t.me/Triplem2000",
        telegramHandle: "@Triplem2000",
    },
    url: "https://github.com/molaei2000",
    icon: "/favicon.png",
    contactEmail: "mahdi.molaei2000@gmail.com",
    /**
     * A CV in public/ (e.g. "/cv.pdf"). When set, the header, the mobile menu and /about show a
     * download button.
     */
    cv: "/MohammadMahdiMolaei.pdf" as string,
    /**
     * Looking for a new role. Shows the "Open to work" badge (hero, footer) and the next-chapter
     * node on the Experience timeline and /about, which take over the gold "current" marker from
     * the latest job. Set to false once a new role starts.
     */
    openToWork: true as boolean,
};

export default meta;

/** Public profiles, in display order. Also feeds `sameAs` in the Person JSON-LD. */
export const socialLinks = [
    { label: "GitHub", href: meta.social.github, icon: "tm:github" },
    { label: "LinkedIn", href: meta.social.linkedin, icon: "tm:linkedin" },
    { label: "Telegram", href: meta.social.telegram, icon: "tm:telegram" },
] as const;

/**
 * Reference to the site owner's Person node, the `schemaOrg.identity` in nuxt.config.ts. Pages
 * point at it from their JSON-LD instead of repeating the person.
 */
export const personRef = { "@id": `${meta.siteUrl}/#identity` } as const;
