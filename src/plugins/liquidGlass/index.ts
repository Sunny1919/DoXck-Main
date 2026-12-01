/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { managedStyleRootNode } from "@api/Styles";
import { Devs } from "@utils/constants";
import { createAndAppendStyle } from "@utils/css";
import definePlugin, { OptionType, StartAt } from "@utils/types";

const STYLE_ID = "doxck-liquid-glass";
const FILTER_ID = "doxck-liquid-glass-refraction";

const settings = definePluginSettings({
    blur: {
        type: OptionType.SLIDER,
        description: "Độ mờ của kính (px)",
        markers: [0, 4, 8, 12, 16, 20, 30, 40],
        default: 16,
        stickToMarkers: false,
        onChange: () => update()
    },
    saturation: {
        type: OptionType.SLIDER,
        description: "Độ bão hòa màu phía sau kính (%)",
        markers: [100, 120, 140, 160, 180, 200, 250],
        default: 160,
        stickToMarkers: false,
        onChange: () => update()
    },
    opacity: {
        type: OptionType.SLIDER,
        description: "Độ trong suốt của nền kính (%)",
        markers: [5, 10, 20, 30, 40, 50, 60],
        default: 25,
        stickToMarkers: false,
        onChange: () => update()
    },
    refraction: {
        type: OptionType.BOOLEAN,
        description: "Hiệu ứng khúc xạ (méo nhẹ phía sau kính, chỉ Chromium)",
        default: true,
        onChange: () => update()
    },
    specular: {
        type: OptionType.BOOLEAN,
        description: "Viền sáng phản chiếu quanh kính",
        default: true,
        onChange: () => update()
    },
    background: {
        type: OptionType.STRING,
        description: "Ảnh nền (URL). Để trống để dùng nền gradient mặc định",
        default: "",
        onChange: () => update()
    }
});

const GLASS_SELECTORS = [
    '[class*="sidebar_"]',
    '[class*="panels_"]',
    '[class*="chatContent_"] form',
    '[class*="membersWrap_"]',
    '[class*="popout_"]',
    '[class*="menu_"][role="menu"]',
    '[class*="layer_"] [class*="focusLock_"] [class*="root_"]',
    '[class*="tooltip_"]'
];

function css() {
    const { blur, saturation, opacity, refraction, specular, background } = settings.store;
    const a = (opacity / 100).toFixed(2);
    const backdrop = `${refraction ? `url(#${FILTER_ID}) ` : ""}blur(${blur}px) saturate(${saturation}%)`;
    const sel = GLASS_SELECTORS.join(",\n");

    const bg = background.trim()
        ? `url("${background.trim().replace(/["\\n]/g, "")}") center / cover no-repeat fixed`
        : "linear-gradient(135deg, #5b6cff 0%, #b04bff 45%, #ff6ec7 100%) fixed";

    return `
html.doxck-liquid-glass body {
    background: ${bg} !important;
}

html.doxck-liquid-glass {
    --background-base-lowest: transparent;
    --background-base-lower: rgba(255, 255, 255, ${a});
    --background-base-low: rgba(255, 255, 255, ${a});
    --background-surface-high: rgba(255, 255, 255, ${a});
    --chat-background-default: transparent;
}

html.doxck-liquid-glass #app-mount,
html.doxck-liquid-glass [class*="appAsidePanelWrapper_"],
html.doxck-liquid-glass [class*="bg_"],
html.doxck-liquid-glass [class*="base_"],
html.doxck-liquid-glass [class*="content_"][class*="page_"],
html.doxck-liquid-glass [class*="chat_"] {
    background: transparent !important;
}

html.doxck-liquid-glass :is(
${sel}
) {
    background: rgba(255, 255, 255, ${a}) !important;
    -webkit-backdrop-filter: ${backdrop};
    backdrop-filter: ${backdrop};
    ${specular ? `
    box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.45),
        inset 0 -1px 0 rgba(255, 255, 255, 0.08),
        inset 1px 0 0 rgba(255, 255, 255, 0.15),
        0 8px 32px rgba(0, 0, 0, 0.25);
    border: 1px solid rgba(255, 255, 255, 0.18);` : ""}
}
`;
}

let style: HTMLStyleElement | undefined;
let svg: SVGSVGElement | undefined;

function ensureFilter() {
    if (svg) return;
    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.style.position = "absolute";
    svg.style.pointerEvents = "none";
    svg.innerHTML = `
<filter id="${FILTER_ID}" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="noise"/>
    <feGaussianBlur in="noise" stdDeviation="3" result="smooth"/>
    <feDisplacementMap in="SourceGraphic" in2="smooth" scale="28" xChannelSelector="R" yChannelSelector="G"/>
</filter>`;
    document.body.append(svg);
}

function update() {
    if (!style) return;
    style.textContent = css();
    if (settings.store.refraction) ensureFilter();
}

export default definePlugin({
    name: "LiquidGlass",
    description: "Hiệu ứng Liquid Glass (kính lỏng) cho Discord: bật/tắt và tinh chỉnh độ mờ, khúc xạ, viền sáng",
    tags: ["Appearance", "Customisation"],
    authors: [Devs.DoXck],
    settings,

    startAt: StartAt.DOMContentLoaded,

    start() {
        style = createAndAppendStyle(STYLE_ID, managedStyleRootNode);
        document.documentElement.classList.add("doxck-liquid-glass");
        update();
    },

    stop() {
        document.documentElement.classList.remove("doxck-liquid-glass");
        style?.remove();
        style = undefined;
        svg?.remove();
        svg = undefined;
    }
});
