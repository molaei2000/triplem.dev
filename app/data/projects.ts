import type { ExperienceShot } from "./experience";
import type { StackId } from "./stack";
/**
 * Structure for the Projects section. Everything a reader sees as prose lives
 * in i18n under `projects.items.<id>` (kind, year, client, summary,
 * highlights); this file holds what doesn't translate: names, links, stack.
 */
export interface ProjectLink {
    id: string;
    /** Brand name, shown as is in both locales. */
    name: string;
    /** Label for the link, shown as is in both locales. */
    host: string;
    link: string;
}

export interface FeaturedProject extends ProjectLink {
    stack: StackId[];
    /** Number of `highlights.N` messages for this project. */
    highlights: number;
    /** Optional screenshots, rendered with `ExperienceFrame`. `alt.N` in i18n. */
    shots?: ExperienceShot[];
}

/** The four M1 products, shown as cards. */
export const featuredProjects: FeaturedProject[] = [
    {
        id: "kadiato",
        name: "Kadiato",
        host: "kadiato.com",
        link: "https://kadiato.com",
        stack: ["nuxt", "vue"],
        highlights: 3,
    },
    {
        id: "kafiato",
        name: "Kafiato",
        host: "kafiato.com",
        link: "https://kafiato.com",
        stack: ["nuxt", "vue"],
        highlights: 3,
    },
    {
        id: "m1planner",
        name: "M1Planner",
        host: "m1planner.com",
        link: "https://m1planner.com",
        stack: ["nuxt", "vue"],
        highlights: 3,
    },
    {
        id: "herkoul",
        name: "Herkoul",
        host: "herkoul.com",
        link: "https://herkoul.com",
        stack: ["nuxt", "vue"],
        highlights: 3,
    },
];

/** Client and personal work, most recent first, shown as a compact list. */
export const moreProjects: ProjectLink[] = [
    { id: "tarazoo", name: "Tarazoo", host: "etarazoo.com", link: "https://etarazoo.com/" },
    {
        id: "hayperdigital",
        name: "Hayper Digital",
        host: "hayperdigital.com",
        link: "https://hayperdigital.com/",
    },
    { id: "nctevo", name: "NCT Evo", host: "nctevo.com", link: "https://nctevo.com" },
    {
        id: "carallumafit",
        name: "Carallumafit",
        host: "carallumafit.com",
        link: "https://carallumafit.com/",
    },
    { id: "paytomoon", name: "Pay to Moon", host: "paytomoon.com", link: "https://paytomoon.com" },
];
