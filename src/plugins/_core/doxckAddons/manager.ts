/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { isVencordPluginFile } from "@api/RuntimeAddons";
import { Logger } from "@utils/Logger";
import { FluxDispatcher } from "@webpack/common";

import { AddonAccess, primeConfigs, setAddonAccess, unpatchAllFor } from "./api";

const logger = new Logger("BetterDiscordCompat", "#8aadf4");

export type AddonType = "plugin" | "theme";

export interface Addon {
    type: AddonType;
    filename: string;
    name: string;
    version: string;
    author: string;
    description: string;
    code: string;
    enabled: boolean;
    error?: string;
    instance?: any;
    cleanup?: (() => void)[];
}

let addons: Addon[] = [];
const listeners = new Set<() => void>();

let isEnabled: (key: string) => boolean = () => false;
let setEnabled: (key: string, value: boolean) => void = () => { };

const keyOf = (type: AddonType, name: string) => `${type}:${name}`;
const notify = () => listeners.forEach(l => l());

export const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
export const getAddons = () => addons;

function parseMeta(code: string, filename: string) {
    const fallback = filename.replace(/\.(plugin\.js|theme\.css)$/, "");
    const meta: Record<string, string> = {};

    const first = code.split("\n", 1)[0];
    const legacyStart = first.indexOf("//META");
    if (legacyStart !== -1) {
        try {
            Object.assign(meta, JSON.parse(first.slice(legacyStart + 6, first.lastIndexOf("*//"))));
        } catch { }
    } else {
        const block = code.match(/\/\*\*([\s\S]*?)\*\//);
        if (block) {
            for (const line of block[1].split("\n")) {
                const m = line.match(/^\s*\*?\s*@(\w+)\s+(.*?)\s*$/);
                if (m) meta[m[1]] = m[2];
            }
        }
    }

    return {
        name: meta.name || fallback,
        version: meta.version || "0.0.0",
        author: meta.author || "Unknown",
        description: meta.description || "",
        raw: meta
    };
}

// ------------------------------------------------------------ require() for plugins

class MiniEmitter {
    private handlers = new Map<string, Set<(...a: any[]) => void>>();

    on(e: string, f: (...a: any[]) => void) {
        if (!this.handlers.has(e)) this.handlers.set(e, new Set());
        this.handlers.get(e)!.add(f);
        return this;
    }
    addListener = this.on;

    off(e: string, f: (...a: any[]) => void) {
        this.handlers.get(e)?.delete(f);
        return this;
    }
    removeListener = this.off;

    once(e: string, f: (...a: any[]) => void) {
        const wrapper = (...a: any[]) => { this.off(e, wrapper); f(...a); };
        return this.on(e, wrapper);
    }

    emit(e: string, ...a: any[]) {
        this.handlers.get(e)?.forEach(f => f(...a));
        return !!this.handlers.get(e)?.size;
    }
}

const pathShim = {
    sep: "/",
    join: (...p: string[]) => p.join("/").replace(/\/+/g, "/"),
    resolve: (...p: string[]) => p.join("/").replace(/\/+/g, "/"),
    basename: (p: string, ext?: string) => {
        const b = p.split(/[\\/]/).pop() ?? "";
        return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b;
    },
    dirname: (p: string) => p.split(/[\\/]/).slice(0, -1).join("/") || ".",
    extname: (p: string) => p.match(/\.[^./\\]+$/)?.[0] ?? ""
};

function makeRequire(addonName: string) {
    return (id: string) => {
        switch (id) {
            case "path": return pathShim;
            case "events": return Object.assign(MiniEmitter, { EventEmitter: MiniEmitter, default: MiniEmitter });
            case "electron": return {
                shell: { openExternal: (url: string) => window.open(url, "_blank") },
                clipboard: { writeText: (t: string) => navigator.clipboard.writeText(t) }
            };
            case "process": return (window as any).process ?? {};
            default:
                throw new Error(`[${addonName}] require("${id}") is not supported by the DoXck BetterDiscord compatibility layer`);
        }
    };
}

// ------------------------------------------------------------ plugins

function evaluatePlugin(addon: Addon) {
    const meta = parseMeta(addon.code, addon.filename);
    const module: { exports: any; } = { exports: {} };
    const fn = new Function("module", "exports", "require", "__filename", "__dirname", `${addon.code}\n//# sourceURL=bd-plugin://${addon.filename}`);
    fn(module, module.exports, makeRequire(addon.name), addon.filename, "");

    const exported = module.exports;
    if (typeof exported !== "function") return exported;

    try {
        return new (exported as any)(meta);
    } catch (e: any) {
        if (!(e instanceof TypeError) || !/constructor/.test(e.message)) throw e;
        return (exported as any)(meta);
    }
}

function startPlugin(addon: Addon) {
    if (addon.instance) return;

    addon.instance = evaluatePlugin(addon);
    addon.cleanup = [];
    addon.instance.load?.();
    addon.instance.start();

    if (typeof addon.instance.onSwitch === "function") {
        const handler = () => {
            try { addon.instance.onSwitch(); } catch (e) { logger.error(addon.name, "onSwitch failed", e); }
        };
        FluxDispatcher.subscribe("CHANNEL_SELECT", handler);
        addon.cleanup.push(() => FluxDispatcher.unsubscribe("CHANNEL_SELECT", handler));
    }

    if (typeof addon.instance.observer === "function") {
        const observer = new MutationObserver(records => {
            for (const r of records) {
                try { addon.instance.observer(r); } catch (e) { logger.error(addon.name, "observer failed", e); }
            }
        });
        observer.observe(document.body, { childList: true, subtree: true, attributes: true });
        addon.cleanup.push(() => observer.disconnect());
    }
}

function stopPlugin(addon: Addon) {
    if (!addon.instance) return;
    try { addon.instance.stop?.(); } catch (e) { logger.error(addon.name, "stop failed", e); }
    addon.cleanup?.forEach(c => c());
    addon.cleanup = undefined;
    unpatchAllFor(addon.name);
    addon.instance = undefined;
}

// ------------------------------------------------------------ themes

const themeStyleId = (addon: Addon) => `bd-compat-theme-${addon.name.replace(/\s+/g, "-")}`;

function startTheme(addon: Addon) {
    let el = document.getElementById(themeStyleId(addon)) as HTMLStyleElement | null;
    if (!el) {
        el = document.createElement("style");
        el.id = themeStyleId(addon);
        document.head.append(el);
    }
    el.textContent = addon.code;
}

const stopTheme = (addon: Addon) => document.getElementById(themeStyleId(addon))?.remove();

// ------------------------------------------------------------ public

function enableAddon(addon: Addon) {
    addon.error = undefined;
    try {
        if (addon.type === "plugin") startPlugin(addon);
        else startTheme(addon);
        addon.enabled = true;
    } catch (e: any) {
        addon.enabled = false;
        addon.error = String(e?.message ?? e);
        stopPlugin(addon);
        logger.error(`Failed to start ${addon.name}`, e);
    }
}

function disableAddon(addon: Addon) {
    if (addon.type === "plugin") stopPlugin(addon);
    else stopTheme(addon);
    addon.enabled = false;
}

export function setAddonEnabled(addon: Addon, value: boolean) {
    setEnabled(keyOf(addon.type, addon.name), value);
    if (value) enableAddon(addon);
    else disableAddon(addon);
    notify();
}

function stopAll() {
    for (const a of addons) disableAddon(a);
}

export async function reloadAddons() {
    stopAll();

    const { addons: all, configs } = await VencordNative.addons.list();
    // Vencord-style plugins are registered at startup by the plugin manager, not here
    const raw = all.filter(a => !(a.type === "plugin" && isVencordPluginFile(a.filename, a.content)));
    primeConfigs(configs);

    addons = raw.map(r => {
        const meta = parseMeta(r.content, r.filename);
        return {
            type: r.type,
            filename: r.filename,
            name: meta.name,
            version: meta.version,
            author: meta.author,
            description: meta.description,
            code: r.content,
            enabled: false
        } satisfies Addon;
    });

    // libraries (ZeresPluginLibrary and friends) have to be ready before the plugins that use them
    const isLib = (a: Addon) => /library/i.test(a.name);
    addons.sort((a, b) => Number(isLib(b)) - Number(isLib(a)) || a.name.localeCompare(b.name));

    for (const addon of addons) {
        if (isEnabled(keyOf(addon.type, addon.name))) enableAddon(addon);
    }
    notify();
}

export function initManager(get: (key: string) => boolean, set: (key: string, value: boolean) => void) {
    isEnabled = get;
    setEnabled = set;

    const find = (type: AddonType, name: string) => addons.find(a => a.type === type && a.name === name);
    const access: AddonAccess = {
        isEnabled: (type, name) => !!find(type, name)?.enabled,
        enable: (type, name) => { const a = find(type, name); if (a) setAddonEnabled(a, true); },
        disable: (type, name) => { const a = find(type, name); if (a) setAddonEnabled(a, false); },
        toggle: (type, name) => { const a = find(type, name); if (a) setAddonEnabled(a, !a.enabled); },
        get: (type, name) => find(type, name),
        getAll: type => addons.filter(a => a.type === type),
        reload: (type, name) => {
            const a = find(type, name);
            if (a?.enabled) {
                disableAddon(a);
                enableAddon(a);
                notify();
            }
        }
    };
    setAddonAccess(access);
}

export function shutdownManager() {
    stopAll();
    addons = [];
    setAddonAccess(undefined);
    notify();
}
