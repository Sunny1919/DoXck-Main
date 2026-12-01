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
    'nav[class*="guilds_"]',
    'nav[class*="privateChannels_"]',
    '[class*="sidebarList"]',
    '[class*="chatContent_"]',
    '[class*="aside_"]',
    '[class*="membersWrap_"]',
    '[class*="panels_"]',
    '[class*="popout_"]',
    '[class*="menu_"][role="menu"]',
    '[class*="modalContentInner_"]',
    '[class*="tooltip_"]'
];

const TRANSPARENT_SELECTORS = [
    "#app-mount",
    '[class^="bg_"]',
    '[class*="app_"]',
    '[class*="base_"]',
    '[class*="content_"]',
    '[class^="chat_"]',
    '[class*="sidebar_"]',
    '[class*="layer_"]',
    '[class*="container_"][class*="theme-"]',
    '[class*="privateChannels_"] [class*="scroller_"]',
    '[class*="chatContent_"] [class*="scroller_"]',
    '[class*="aside_"] > *'
];

function css() {
    const { blur, saturation, opacity, refraction, specular, background } = settings.store;
    const a = opacity / 100;
    const backdrop = `${refraction ? `url(#${FILTER_ID}) ` : ""}blur(${blur}px) saturate(${saturation}%) brightness(1.08)`;

    const bg = background.trim()
        ? `url("${background.trim().replace(/["\\\n]/g, "")}") center / cover no-repeat`
        : `radial-gradient(at 12% 18%, #ff5fa2 0, transparent 46%),
           radial-gradient(at 88% 12%, #4f8cff 0, transparent 46%),
           radial-gradient(at 72% 88%, #8a5bff 0, transparent 52%),
           radial-gradient(at 8% 92%, #19d3c5 0, transparent 46%),
           #1b1033`;

    return `
:root,
:root body {
    background: ${bg} !important;
    background-attachment: fixed !important;
    background-size: cover !important;
}

:root :is(
${TRANSPARENT_SELECTORS.join(",\n")}
) {
    background: transparent !important;
    background-color: transparent !important;
}

:root :is(
${GLASS_SELECTORS.join(",\n")}
) {
    background:
        linear-gradient(135deg, rgba(255, 255, 255, ${(a * 0.6).toFixed(2)}) 0%, rgba(255, 255, 255, ${(a * 0.12).toFixed(2)}) 100%),
        rgba(12, 12, 30, 0.34) !important;
    -webkit-backdrop-filter: ${backdrop};
    backdrop-filter: ${backdrop};
    border-radius: 14px;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
    ${specular ? `
    box-shadow:
        inset 1.5px 1.5px 1px -0.5px rgba(255, 255, 255, 0.75),
        inset -1px -1px 1px -0.5px rgba(255, 255, 255, 0.35),
        inset 0 0 22px rgba(255, 255, 255, 0.07),
        0 10px 40px rgba(0, 0, 0, 0.35);
    border: 1px solid rgba(255, 255, 255, 0.16);` : ""}
}

:root [class*="chatContent_"] {
    margin: 0 6px 6px 0;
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
        update();
    },

    stop() {
        style?.remove();
        style = undefined;
        svg?.remove();
        svg = undefined;
    }
});
