/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { app } from "electron";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "fs";
import { join } from "path";

export interface RawAddon {
    type: "plugin" | "theme";
    filename: string;
    content: string;
    mtime: number;
}

export interface AddonList {
    addons: RawAddon[];
    configs: Record<string, string>;
}

// One folder for everything: BetterDiscord plugins (*.plugin.js), Vencord plugins (*.vc.js) and themes (*.theme.css)
export const ADDONS_DIR = join(app.getPath("appData"), "DoXck");
const PLUGINS_DIR = join(ADDONS_DIR, "plugins");
const THEMES_DIR = join(ADDONS_DIR, "themes");

function ensureDirs() {
    for (const dir of [ADDONS_DIR, PLUGINS_DIR, THEMES_DIR]) {
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    }
}

const safeName = (name: string) => name.replace(/[^\w .-]/g, "_");

export function listAddons(): AddonList {
    ensureDirs();
    const addons: RawAddon[] = [];
    const configs: Record<string, string> = {};

    for (const file of readdirSync(PLUGINS_DIR)) {
        const full = join(PLUGINS_DIR, file);
        try {
            if (file.endsWith(".config.json")) {
                configs[file.slice(0, -".config.json".length)] = readFileSync(full, "utf8");
            } else if (file.endsWith(".js")) {
                addons.push({ type: "plugin", filename: file, content: readFileSync(full, "utf8"), mtime: statSync(full).mtimeMs });
            }
        } catch { }
    }

    for (const file of readdirSync(THEMES_DIR)) {
        if (!file.endsWith(".theme.css")) continue;
        const full = join(THEMES_DIR, file);
        try {
            addons.push({ type: "theme", filename: file, content: readFileSync(full, "utf8"), mtime: statSync(full).mtimeMs });
        } catch { }
    }

    return { addons, configs };
}

export function writeConfig(name: string, data: string) {
    ensureDirs();
    writeFileSync(join(PLUGINS_DIR, `${safeName(name)}.config.json`), data, "utf8");
}

export async function fetchUrl(url: string, init: { method?: string; headers?: Record<string, string>; body?: string; } = {}) {
    if (!/^https?:\/\//i.test(url)) throw new Error("Only http(s) urls are supported");

    const res = await fetch(url, { method: init.method, headers: init.headers, body: init.body, redirect: "follow" });

    return {
        status: res.status,
        statusText: res.statusText,
        url: res.url,
        headers: [...res.headers.entries()],
        body: Buffer.from(await res.arrayBuffer()).toString("base64")
    };
}
