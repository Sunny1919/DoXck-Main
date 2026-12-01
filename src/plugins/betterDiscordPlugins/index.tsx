/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType, StartAt } from "@utils/types";

import { AddonManager } from "./AddonManager";
import { createBdApi } from "./api";
import { initManager, reloadAddons, shutdownManager } from "./manager";

const settings = definePluginSettings({
    enabled: {
        type: OptionType.CUSTOM,
        default: {} as Record<string, boolean>
    },
    manager: {
        type: OptionType.COMPONENT,
        component: AddonManager
    }
});

export default definePlugin({
    name: "BetterDiscordPlugins",
    description: "Load BetterDiscord plugins (.plugin.js) and themes (.theme.css) from the BetterDiscord folder",
    tags: ["Developers", "Utility"],
    authors: [Devs.DoXck],
    enabledByDefault: true,
    settings,

    startAt: StartAt.WebpackReady,

    async start() {
        initManager(
            key => !!settings.store.enabled[key],
            (key, value) => { settings.store.enabled = { ...settings.store.enabled, [key]: value }; }
        );
        Object.defineProperty(window, "BdApi", { value: createBdApi(), writable: true, configurable: true });
        (window as any).global ??= window;

        await reloadAddons();
    },

    stop() {
        shutdownManager();
        delete (window as any).BdApi;
    }
});
