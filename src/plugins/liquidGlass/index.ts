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

import themeData from "./themes.json";

interface GlassTheme {
    isLight: boolean;
    primary: string;
    secondary: string;
    glow: string;
    rimTop: string;
    rimBottom: string;
    textColor: string;
    uiTextColor?: string;
    uiMutedColor?: string;
    borderColor: string;
    overlayRgb: string;
    pureBg: string;
    sidebarHoverBg: string;
}

const THEMES = themeData as unknown as Record<string, GlassTheme>;
const CUSTOM = "Custom";

const STYLE_ID = "doxck-liquid-glass";
const FILTER_ID = "doxck-liquid-glass-refraction";

const update = () => applyStyle();

const settings = definePluginSettings({
    theme: {
        type: OptionType.SELECT,
        description: "Theme màu (27 theme Liquid Glass, hoặc Custom để tự chỉnh gradient)",
        options: [
            ...Object.keys(THEMES).map(name => ({ label: name, value: name, default: name === "Chroma Glow" })),
            { label: "Custom (tự chỉnh gradient)", value: CUSTOM }
        ],
        onChange: update
    },
    customColors: {
        type: OptionType.STRING,
        description: "Custom: 2-5 màu hex cách nhau bởi dấu phẩy, vd #ff5fa2, #4f8cff, #8a5bff",
        default: "#ff5fa2, #4f8cff, #8a5bff, #19d3c5",
        onChange: update
    },
    customLight: {
        type: OptionType.BOOLEAN,
        description: "Custom: dùng giao diện sáng (chữ đen, kính trắng)",
        default: false,
        onChange: update
    },
    dynamicColor: {
        type: OptionType.BOOLEAN,
        description: "Dynamic color: nền gradient trôi chậm liên tục",
        default: false,
        onChange: update
    },
    seamless: {
        type: OptionType.BOOLEAN,
        description: "Liền mạch: cả app là một tấm kính (tắt = các panel nổi rời nhau)",
        default: true,
        onChange: update
    },
    strength: {
        type: OptionType.SLIDER,
        description: "Độ đậm của kính (%) - thấp hơn thì trong hơn",
        markers: [5, 10, 15, 20, 30, 40, 50, 60],
        default: 30,
        stickToMarkers: false,
        onChange: update
    },
    blur: {
        type: OptionType.SLIDER,
        description: "Độ mờ của kính (px)",
        markers: [0, 4, 8, 12, 16, 24, 32, 40],
        default: 24,
        stickToMarkers: false,
        onChange: update
    },
    saturation: {
        type: OptionType.SLIDER,
        description: "Độ bão hòa màu phía sau kính (%)",
        markers: [100, 120, 140, 160, 180, 200, 250],
        default: 170,
        stickToMarkers: false,
        onChange: update
    },
    refraction: {
        type: OptionType.BOOLEAN,
        description: "Hiệu ứng khúc xạ (méo nhẹ phía sau kính nổi, chỉ Chromium)",
        default: true,
        onChange: update
    },
    specular: {
        type: OptionType.BOOLEAN,
        description: "Viền sáng phản chiếu và bóng đổ cho kính nổi",
        default: true,
        onChange: update
    },
    background: {
        type: OptionType.STRING,
        description: "Ảnh nền (URL). Để trống để dùng gradient của theme",
        default: "",
        onChange: update
    }
});

const rgba = (rgb: string, a: number) => `rgba(${rgb}, ${Math.min(Math.max(a, 0), 1).toFixed(2)})`;

function customTheme(): GlassTheme {
    const light = settings.store.customLight;
    const colors = settings.store.customColors
        .split(",")
        .map(c => c.trim())
        .filter(c => /^#[0-9a-f]{3,8}$/i.test(c))
        .slice(0, 5);
    if (colors.length < 2) colors.push("#5b6cff", "#b04bff");

    const spots = ["12% 18%", "88% 12%", "72% 88%", "8% 92%", "50% 50%"];
    const base = light ? "#eef2ff" : "#10101e";
    const blobs = colors.map((c, i) => `radial-gradient(circle at ${spots[i]}, ${c} 0%, transparent 52%)`);

    return {
        isLight: light,
        primary: colors[0],
        secondary: colors[1],
        glow: `${colors[0]}40`,
        rimTop: light ? "rgba(255, 255, 255, 0.92)" : "rgba(255, 255, 255, 0.44)",
        rimBottom: `${colors[1]}55`,
        textColor: light ? "#0f172a" : "#f8fafc",
        borderColor: light ? "rgba(15, 23, 42, 0.14)" : "rgba(255, 255, 255, 0.16)",
        overlayRgb: light ? "244, 248, 255" : "12, 12, 30",
        pureBg: `${blobs.join(", ")}, ${base}`,
        sidebarHoverBg: light ? "rgba(15, 23, 42, 0.08)" : "rgba(255, 255, 255, 0.1)"
    };
}

function css() {
    const { theme: themeName, seamless, strength, blur, saturation, refraction, specular, background, dynamicColor } = settings.store;
    const t = themeName === CUSTOM ? customTheme() : THEMES[themeName as string] ?? THEMES["Chroma Glow"];

    const a = strength / 100;
    const text = t.uiTextColor ?? t.textColor;
    const muted = t.uiMutedColor ?? `color-mix(in srgb, ${text} 70%, transparent)`;
    const subtle = `color-mix(in srgb, ${text} 52%, transparent)`;
    const hover = t.sidebarHoverBg;
    const selected = `color-mix(in srgb, ${t.primary} 28%, transparent)`;

    const tint = rgba(t.overlayRgb, a);
    const tintHigh = rgba(t.overlayRgb, a + 0.16);
    const floating = rgba(t.overlayRgb, Math.max(a + 0.34, 0.72));
    const field = rgba(t.overlayRgb, a + 0.08);

    const backdrop = `${refraction ? `url(#${FILTER_ID}) ` : ""}blur(${blur}px) saturate(${saturation}%) brightness(${t.isLight ? 1.05 : 1.12})`;
    const flatBackdrop = `blur(${Math.round(blur / 2)}px) saturate(${saturation}%)`;

    const wallpaper = background.trim()
        ? `url("${background.trim().replace(/["\\\n]/g, "")}") center / cover no-repeat`
        : t.pureBg;

    const vars: Record<string, string> = {
        "--background-base-lowest": "transparent",
        "--background-base-lower": "transparent",
        "--background-base-low": "transparent",
        "--background-surface-high": tintHigh,
        "--background-surface-higher": tintHigh,
        "--background-surface-highest": floating,
        "--bg-surface-raised": tintHigh,
        "--chat-background": "transparent",
        "--chat-background-default": "transparent",
        "--app-frame-background": "transparent",
        "--panel-bg": "transparent",
        "--card-background-default": field,
        "--card-secondary-bg": field,
        "--input-background-default": field,
        "--modal-background": floating,
        "--modal-footer-background": tintHigh,
        "--background-code": field,
        "--background-scrim": rgba(t.overlayRgb, 0.35),
        "--background-mod-subtle": "transparent",
        "--background-mod-normal": hover,
        "--background-mod-muted": hover,
        "--background-mod-strong": hover,
        "--interactive-background-default": "transparent",
        "--interactive-background-hover": hover,
        "--interactive-background-active": hover,
        "--interactive-background-selected": selected,
        "--background-accent": selected,
        "--control-secondary-background-default": field,
        "--control-secondary-background-hover": tintHigh,
        "--control-secondary-background-active": tintHigh,
        "--control-icon-only-background-hover": hover,
        "--control-icon-only-background-active": hover,
        "--background-brand": t.primary,
        "--control-primary-background-default": t.primary,
        "--control-primary-background-hover": `color-mix(in srgb, ${t.primary} 86%, ${text})`,
        "--control-primary-background-active": `color-mix(in srgb, ${t.primary} 72%, ${text})`,
        "--text-default": text,
        "--text-strong": text,
        "--text-muted": muted,
        "--text-subtle": subtle,
        "--text-link": t.primary,
        "--text-brand": t.primary,
        "--channels-default": muted,
        "--interactive-text-default": muted,
        "--interactive-text-hover": text,
        "--interactive-text-active": text,
        "--interactive-icon-default": muted,
        "--interactive-icon-hover": text,
        "--interactive-icon-active": text,
        "--control-secondary-text-default": text,
        "--control-secondary-icon-default": text,
        "--control-icon-only-icon-default": muted,
        "--control-icon-only-icon-hover": text,
        "--input-text-default": text,
        "--input-placeholder-text-default": subtle,
        "--input-icon-default": muted,
        "--border-subtle": t.borderColor,
        "--border-normal": t.borderColor,
        "--border-strong": t.borderColor,
        "--border-muted": t.borderColor
    };
    const varCss = Object.entries(vars).map(([k, v]) => `    ${k}: ${v} !important;`).join("\n");

    const rim = specular ? `
    box-shadow:
        inset 0 1px 0 ${t.rimTop},
        inset 0 -1px 0 ${t.rimBottom},
        inset 0 0 0 1px ${t.borderColor},
        0 14px 44px rgba(0, 0, 0, ${t.isLight ? 0.16 : 0.34}),
        0 0 36px ${t.glow} !important;` : "";

    const floatingSelectors = [
        '[role="menu"]',
        '[class*="popout_"]',
        '[class*="tooltip_"]',
        '[class*="modal__"]',
        '[class*="container_"][class*="padding-size-"]',
        '[class*="modalContentInner_"]',
        '[class*="autocomplete_"]',
        '[class*="contentWrapper_"][class*="picker"]',
        '[class*="emojiPicker"]',
        '[class*="toast"]',
        '[class*="layerContainer_"] [class*="container_"][class*="theme-"]'
    ];

    const dynamicCss = dynamicColor ? `
@keyframes doxck-lg-drift {
    0% { background-position: 0% 10%; }
    50% { background-position: 100% 90%; }
    100% { background-position: 0% 10%; }
}
:root {
    background-size: 190% 190% !important;
    animation: doxck-lg-drift 45s ease-in-out infinite;
}` : "";

    const layout = seamless ? `
/* one continuous sheet of glass */
:root [class^="bg_"] {
    background: ${tint} !important;
    -webkit-backdrop-filter: ${flatBackdrop};
    backdrop-filter: ${flatBackdrop};
}
:root [class^="chat_"] { border-left: 1px solid ${t.borderColor}; }
:root [class*="aside_"] { border-left: 1px solid ${t.borderColor}; }
:root nav[class*="privateChannels_"],
:root [class*="sidebarList"] { border-right: 1px solid ${t.borderColor}; }
` : `
/* separate floating glass cards */
:root :is(
    nav[class*="guilds_"],
    nav[class*="privateChannels_"],
    [class*="sidebarList"],
    [class*="chatContent_"],
    [class*="aside_"],
    [class*="membersWrap_"],
    [class*="panels_"]
) {
    background: ${tint} !important;
    -webkit-backdrop-filter: ${backdrop};
    backdrop-filter: ${backdrop};
    border-radius: 16px;
    ${rim}
}
:root [class*="chatContent_"] { margin: 0 8px 8px 0; }
`;

    return `
:root,
[class*="theme-"] {
${varCss}
    color-scheme: ${t.isLight ? "light" : "dark"};
}
:root {
    background: ${wallpaper} !important;
    background-attachment: fixed !important;
    background-size: cover !important;
}
:root body { background: transparent !important; }
${dynamicCss}

:root :is(
    #app-mount,
    [class*="app_"],
    [class*="base_"],
    [class*="content_"],
    [class*="layer_"],
    [class^="chat_"],
    [class*="sidebar_"],
    [class*="scroller_"],
    nav[class*="guilds_"],
    nav[class*="privateChannels_"],
    [class*="panels_"],
    [class*="user-profile-sidebar"],
    [class*="standardSidebarView"],
    [class*="contentRegion"],
    [class*="sidebarRegion"],
    [class*="container_"][class*="theme-"]:not([class*="modal__"])
) {
    background-color: transparent !important;
}
${layout}
/* things that float above content get the full liquid-glass treatment */
:root :is(
${floatingSelectors.join(",\n")}
) {
    background: ${floating} !important;
    -webkit-backdrop-filter: ${backdrop};
    backdrop-filter: ${backdrop};
    border-radius: 14px;
    ${rim}
}

/* chat input floats above the messages */
:root [class*="channelTextArea_"] {
    background: ${field} !important;
    -webkit-backdrop-filter: ${backdrop};
    backdrop-filter: ${backdrop};
    border-radius: 16px;
    ${rim}
}

:root [class*="scroller_"]::-webkit-scrollbar-thumb,
:root [class*="scroller_"]::-webkit-scrollbar-track {
    background-color: color-mix(in srgb, ${text} 22%, transparent) !important;
    border: none !important;
}
:root [class*="scroller_"]::-webkit-scrollbar-track { background-color: transparent !important; }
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
    <feTurbulence type="fractalNoise" baseFrequency="0.006 0.01" numOctaves="2" seed="7" result="noise"/>
    <feGaussianBlur in="noise" stdDeviation="4" result="smooth"/>
    <feDisplacementMap in="SourceGraphic" in2="smooth" scale="16" xChannelSelector="R" yChannelSelector="G"/>
</filter>`;
    document.body.append(svg);
}

function applyStyle() {
    if (!style) return;
    style.textContent = css();
    if (settings.store.refraction) ensureFilter();
}

export default definePlugin({
    name: "LiquidGlass",
    description: "Hiệu ứng Liquid Glass (kính lỏng) cho Discord: 27 theme, dynamic color, gradient tùy chỉnh, chế độ liền mạch",
    tags: ["Appearance", "Customisation"],
    authors: [Devs.DoXck],
    enabledByDefault: true,
    settings,

    startAt: StartAt.DOMContentLoaded,

    start() {
        style = createAndAppendStyle(STYLE_ID, managedStyleRootNode);
        applyStyle();
    },

    stop() {
        style?.remove();
        style = undefined;
        svg?.remove();
        svg = undefined;
    }
});
