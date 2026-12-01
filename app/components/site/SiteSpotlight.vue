<script setup lang="ts">
/**
 * A surface with a soft light that follows the mouse. Adapted from Inspira UI's Card Spotlight
 * (MIT), itself after Magic UI's Magic Card. The pointer position goes straight into CSS
 * variables instead of reactive state, so moving the mouse never re-renders the card. The light
 * sits between the surface's own background and its content (`isolate` + `-z-10`), so children
 * keep their layout. It only answers a mouse: on touch and pen there is no hover to light.
 */
withDefaults(
    defineProps<{
        /** Root element. */
        as?: string;
        /** Radius of the light in px. */
        size?: number;
        /**
         * Any CSS colour. By default the light lifts the surface towards the elevated ivory in the
         * light theme (a gold tint barely shows on ivory) and glows gold in the dark one.
         */
        color?: string;
    }>(),
    { as: "div", size: 360, color: undefined },
);

function move(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    const el = event.currentTarget as HTMLElement;
    const box = el.getBoundingClientRect();
    el.style.setProperty("--spot-x", `${event.clientX - box.left}px`);
    el.style.setProperty("--spot-y", `${event.clientY - box.top}px`);
}
</script>

<template>
    <component
        :is="as"
        class="group/spot relative isolate overflow-hidden"
        :style="{ '--spot-size': `${size}px`, '--spot-color': color }"
        @pointermove="move"
    >
        <span
            aria-hidden="true"
            class="spot pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-500 ease-out-expo group-hover/spot:opacity-100 motion-reduce:transition-none"
        />
        <slot />
    </component>
</template>

<style scoped>
.spot {
    --spot-default: var(--surface-elevated);
    background: radial-gradient(
        var(--spot-size) circle at var(--spot-x, -100%) var(--spot-y, -100%),
        var(--spot-color, var(--spot-default)),
        transparent 70%
    );
}

:global(.dark) .spot {
    --spot-default: color-mix(in oklab, var(--gold) 16%, transparent);
}
</style>
