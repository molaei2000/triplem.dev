<script setup lang="ts">
/**
 * One row of the compact project list: year, name and client, summary, site. The whole row is the
 * link. On mobile the year and the site share the first line.
 */
import type { ProjectLink } from "~/data/projects";

const props = defineProps<{ project: ProjectLink }>();
const { t, te } = useI18n();

/** i18n key for this project (`projects.items.<id>.<key>`). */
const k = (key: string) => `projects.items.${props.project.id}.${key}`;
</script>

<template>
    <NuxtLink
        :to="project.link"
        target="_blank"
        class="group grid-12 items-baseline gap-y-2 border-t border-hairline py-6 no-underline md:py-7"
    >
        <span
            class="eyebrow col-span-2 text-subtle transition-colors group-hover:text-gold md:col-span-1"
        >
            <template v-if="te(k('year'))">{{ t(k("year")) }}</template>
            <span v-else aria-hidden="true">—</span>
        </span>
        <span
            class="col-span-4 flex flex-col gap-1 transition-transform duration-500 ease-out-expo group-hover:translate-x-2 md:col-span-4 rtl:group-hover:-translate-x-2"
        >
            <span
                class="latin-display font-display text-2xl leading-tight font-medium tracking-[-0.02em] md:text-[1.75rem]"
                >{{ project.name }}</span
            >
            <span v-if="te(k('client'))" class="text-sm text-faint">{{ t(k("client")) }}</span>
        </span>
        <span class="col-span-4 text-[15px] leading-relaxed text-subtle md:col-span-5">{{
            t(k("summary"))
        }}</span>
        <span
            class="col-span-2 col-start-3 row-start-1 flex items-center gap-1.5 justify-self-end text-[15px] text-subtle transition-colors group-hover:text-gold md:col-span-2 md:col-start-auto md:row-start-auto"
        >
            <span dir="ltr" class="latin">{{ project.host }}</span>
            <SiteArrow
                direction="external"
                class="transition-transform duration-500 ease-out-expo group-hover:translate-x-0.5 group-hover:-translate-y-0.5 rtl:group-hover:-translate-x-0.5"
            />
        </span>
        <span class="sr-only">{{ t("projects.newTab") }}</span>
    </NuxtLink>
</template>
