<script setup lang="ts">
/**
 * One featured product: kind, year, name, summary, highlights and stack, on a `SiteSpotlight`
 * surface that the mouse lights up. The site link stretches over the whole card, so the card is
 * one click target with one focus ring.
 */
import type { FeaturedProject } from "~/data/projects";

const props = defineProps<{ project: FeaturedProject }>();
const { t } = useI18n();

/** i18n key for this project (`projects.items.<id>.<key>`). */
const k = (key: string) => `projects.items.${props.project.id}.${key}`;
const shot = computed(() => props.project.shots?.[0]);
const highlights = computed(() =>
    Array.from({ length: props.project.highlights }, (_, i) => t(k(`highlights.${i}`))),
);
</script>

<template>
    <SiteSpotlight
        as="article"
        class="group flex h-full flex-col rounded-lg border border-hairline-strong bg-surface p-6 transition-colors duration-300 ease-out-expo hover:border-gold-line has-[a:focus-visible]:border-gold-line has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-3 has-[a:focus-visible]:outline-gold md:p-8"
    >
        <div class="flex items-baseline justify-between gap-4">
            <span class="eyebrow text-subtle">{{ t(k("kind")) }}</span>
            <span class="eyebrow text-faint">{{ t(k("year")) }}</span>
        </div>

        <h3
            class="mt-8 latin-display font-display text-[2.5rem] leading-none font-medium tracking-[-0.035em] md:mt-12 md:text-[3.25rem]"
        >
            {{ project.name }}
        </h3>
        <p class="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-subtle md:text-base">
            {{ t(k("summary")) }}
        </p>

        <ExperienceFrame
            v-if="shot"
            class="mt-6"
            :shot="shot"
            :host="project.host"
            :alt="t(k('alt.0'))"
            sizes="sm:100vw md:480px"
        />

        <ul class="mt-6 flex flex-col gap-3 border-t border-hairline pt-6">
            <li
                v-for="(h, i) in highlights"
                :key="i"
                class="flex gap-3 text-[15px] leading-relaxed md:text-base"
            >
                <span aria-hidden="true" class="mt-[0.8em] h-px w-3 shrink-0 bg-gold" />
                <span>{{ h }}</span>
            </li>
        </ul>

        <div class="mt-auto flex flex-wrap items-center gap-2 pt-8">
            <UiBadge v-for="s in project.stack" :key="s" variant="mono">
                <Icon :name="`tm:${s}`" />
                {{ t(`stack.${s}`) }}</UiBadge
            >
            <UiButton
                as-child
                variant="link"
                size="inline"
                class="ms-auto group-hover:border-gold group-hover:text-gold after:absolute after:inset-0 after:rounded-lg focus-visible:ring-0 focus-visible:outline-none"
            >
                <NuxtLink :to="project.link" target="_blank"
                    ><span dir="ltr" class="latin">{{ project.host }}</span
                    ><span class="sr-only"
                        >: {{ t("projects.external", { name: project.name }) }}</span
                    >
                    <SiteArrow
                        direction="external"
                        class="transition-transform duration-500 ease-out-expo group-hover:translate-x-0.5 group-hover:-translate-y-0.5 rtl:group-hover:-translate-x-0.5"
                /></NuxtLink>
            </UiButton>
        </div>
    </SiteSpotlight>
</template>
