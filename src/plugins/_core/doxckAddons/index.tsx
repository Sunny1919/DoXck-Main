/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType, StartAt } from "@utils/types";

import { createBdApi } from "./api";
import { initManager, reloadAddons, shutdownManager } from "./manager";

const settings = definePluginSettings({
    enabled: {
        type: OptionType.CUSTOM,
        default: {} as Record<string, boolean>
    }
});

export default definePlugin({
    name: "DoXckAddons",
    description: "Core of DoXck: runs BetterDiscord plugins and themes from the shared addons folder",
    authors: [Devs.DoXck],
    required: true,
    hidden: true,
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
