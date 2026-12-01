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
import parseDeclarations from "./parseDeclarations";

// Adds `module.declarations` (getters for every top level variable of a module) like BetterDiscord does
function exposeDeclarations(code: string) {
    try {
        const head = code.match(/^0,(?:function)?\s*\(([^)]*)\)\s*(?:=>)?\s*\{/);
        if (!head) return code;

        const moduleParam = head[1].split(",")[0].trim();
        if (!/^[A-Za-z_$][\w$]*$/.test(moduleParam)) return code;

        const names = [...new Set(parseDeclarations(code.slice(2)))].filter(n => /^[A-Za-z_$][\w$]*$/.test(n));
        if (!names.length) return code;

        const getters = names.map(n => `get ${n}(){return ${n}},set ${n}(_${n}){${n}=_${n}}`).join(",");
        let bodyStart = head[0].length;
        if (code.startsWith('"use strict";', bodyStart)) bodyStart += '"use strict";'.length;

        return `${code.slice(0, bodyStart)}${moduleParam}.declarations=Object.seal({__proto__:null,${getters}});${code.slice(bodyStart)}`;
    } catch {
        return code;
    }
}

const settings = definePluginSettings({
    exposeDeclarations: {
        type: OptionType.BOOLEAN,
        description: "Expose the variables inside Discord modules to plugins (needed by plugins like MessageLoggerV2; makes startup slower)",
        default: true,
        restartNeeded: true
    },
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

    patches: [
        {
            find: "{",
            all: true,
            noWarn: true,
            predicate: () => settings.store.exposeDeclarations,
            replacement: {
                match: /^[\s\S]+$/,
                replace: (code: string) => exposeDeclarations(code)
            }
        }
    ],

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
