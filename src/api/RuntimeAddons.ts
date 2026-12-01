/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType, Plugin } from "@utils/types";

import Plugins from "~plugins";

const logger = new Logger("RuntimeAddons", "#f5a97f");

// OptionType is a const enum, so plain scripts get an equivalent object
const OptionTypes = {
    STRING: OptionType.STRING,
    NUMBER: OptionType.NUMBER,
    BIGINT: OptionType.BIGINT,
    BOOLEAN: OptionType.BOOLEAN,
    SELECT: OptionType.SELECT,
    SLIDER: OptionType.SLIDER,
    COMPONENT: OptionType.COMPONENT,
    CUSTOM: OptionType.CUSTOM
};

export interface RuntimeVencordPlugin {
    filename: string;
    name?: string;
    error?: string;
}

export const runtimeVencordPlugins: RuntimeVencordPlugin[] = [];

// A plugin file written for Vencord rather than BetterDiscord
export const isVencordPluginFile = (filename: string, content: string) =>
    /\.vc\.js$/i.test(filename) || /\bdefinePlugin\s*\(/.test(content);

function toPlugin(def: any, filename: string): Plugin {
    if (!def || typeof def !== "object") throw new Error("module.exports must be a plugin object");
    if (typeof def.name !== "string" || !def.name) throw new Error("plugin has no name");
    if (typeof def.description !== "string") throw new Error("plugin has no description");
    if (def.name in Plugins) throw new Error(`a plugin named ${def.name} already exists`);

    const authors = (Array.isArray(def.authors) && def.authors.length ? def.authors : [Devs.DoXck]).map((a: any) => {
        let id = 0n;
        try { id = BigInt(a?.id ?? 0); } catch { }
        return { name: String(a?.name ?? "Unknown"), id };
    });

    const plugin = definePlugin({ ...def, authors }) as Plugin & { runtimeFile?: string; };
    plugin.runtimeFile = filename;
    return plugin;
}

/**
 * Loads Vencord-style plugins (plain JavaScript) from the addons folder.
 * Has to run synchronously before the plugin manager starts, because patches are collected there.
 */
export function loadRuntimeVencordPlugins() {
    let list;
    try {
        list = VencordNative.addons.listSync();
    } catch (e) {
        logger.error("Failed to list addons", e);
        return;
    }

    for (const addon of list.addons) {
        if (addon.type !== "plugin" || !isVencordPluginFile(addon.filename, addon.content)) continue;

        const entry: RuntimeVencordPlugin = { filename: addon.filename };
        runtimeVencordPlugins.push(entry);

        try {
            const module = { exports: {} as any };
            const fn = new Function("module", "exports", "definePlugin", "definePluginSettings", "OptionType", "Devs", `${addon.content}\n//# sourceURL=doxck-plugin://${addon.filename}`);
            const returned = fn(module, module.exports, (d: any) => d, definePluginSettings, OptionTypes, Devs);

            const def = module.exports && Object.keys(module.exports).length ? module.exports : returned;
            const plugin = toPlugin(def?.default ?? def, addon.filename);

            Plugins[plugin.name] = plugin;
            entry.name = plugin.name;
        } catch (e: any) {
            entry.error = String(e?.message ?? e);
            logger.error(`Failed to load ${addon.filename}`, e);
        }
    }
}
