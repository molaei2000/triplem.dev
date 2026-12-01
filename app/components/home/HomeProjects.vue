<script setup lang="ts">
import { featuredProjects, moreProjects } from "~/data/projects";

const { t } = useI18n();
</script>

<template>
    <SiteSection
        id="projects"
        :label="t('projects.label')"
        :caption="t('projects.caption')"
        coord="y · 6100"
    >
        <template #default="{ titleId }">
            <div class="mt-12 grid-12 gap-y-10 md:mt-18">
                <div class="col-span-4 flex flex-col gap-5 md:col-span-3">
                    <div class="flex flex-col gap-3.5">
                        <h2
                            :id="titleId"
                            class="font-display text-5xl leading-none font-medium tracking-[-0.035em] md:text-[4rem]"
                        >
                            {{ t("projects.title") }}
                        </h2>
                        <span class="eyebrow text-subtle">{{ t("projects.sub") }}</span>
                    </div>
                    <!-- The team name is a Latin island: Persian digits would turn M1 into M۱. -->
                    <i18n-t
                        keypath="projects.intro"
                        tag="p"
                        scope="global"
                        class="max-w-[38ch] text-[17px] leading-relaxed text-subtle"
                    >
                        <template #team><span dir="ltr" class="latin">M1</span></template>
                    </i18n-t>
                </div>

                <SiteReveal class="col-span-4 md:col-span-9">
                    <ul class="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-2">
                        <li v-for="project in featuredProjects" :key="project.id">
                            <ProjectCard :project="project" />
                        </li>
                    </ul>
                </SiteReveal>
            </div>

            <div class="mt-20 grid-12 gap-y-6 md:mt-28">
                <div class="col-span-4 flex flex-col gap-3.5 md:col-span-3">
                    <h3
                        id="projects-more"
                        class="font-display text-[1.75rem] leading-none font-medium tracking-[-0.025em] md:text-[2rem]"
                    >
                        {{ t("projects.more") }}
                    </h3>
                    <span class="eyebrow text-subtle">{{ t("projects.moreSub") }}</span>
                </div>
                <ul
                    class="col-span-4 border-b border-hairline md:col-span-9"
                    aria-labelledby="projects-more"
                >
                    <li v-for="project in moreProjects" :key="project.id">
                        <ProjectRow :project="project" />
                    </li>
                </ul>
            </div>
        </template>
    </SiteSection>
</template>
