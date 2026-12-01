/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { DATA_DIR } from "@main/utils/constants";
import { execFile } from "child_process";
import { IpcMainInvokeEvent, shell } from "electron";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "fs";
import { join, resolve } from "path";

export interface RawAddon {
    type: "plugin" | "theme";
    filename: string;
    content: string;
    mtime: number;
}

// Lives next to the other DoXck/Vencord data (settings, themes) instead of a folder of its own
function baseDir() {
    return resolve(DATA_DIR, "betterdiscord");
}

function ensureDirs() {
    const base = baseDir();
    const plugins = join(base, "plugins");
    const themes = join(base, "themes");
    for (const dir of [base, plugins, themes]) {
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    }
    return { base, plugins, themes };
}

const safeName = (name: string) => name.replace(/[^\w .-]/g, "_");

export function getFolder(_: IpcMainInvokeEvent) {
    return ensureDirs().base;
}

export async function openFolder(_: IpcMainInvokeEvent) {
    const { base } = ensureDirs();

    // shell.openPath reports success on some Windows setups but opens the Desktop instead
    if (process.platform === "win32") {
        execFile("explorer.exe", [base]).on("error", () => { });
        return "";
    }

    return shell.openPath(base);
}

export function listAddons(_: IpcMainInvokeEvent) {
    const { plugins, themes } = ensureDirs();
    const addons: RawAddon[] = [];
    const configs: Record<string, string> = {};

    for (const file of readdirSync(plugins)) {
        const full = join(plugins, file);
        try {
            if (file.endsWith(".plugin.js")) {
                addons.push({ type: "plugin", filename: file, content: readFileSync(full, "utf8"), mtime: statSync(full).mtimeMs });
            } else if (file.endsWith(".config.json")) {
                configs[file.slice(0, -".config.json".length)] = readFileSync(full, "utf8");
            }
        } catch { }
    }

    for (const file of readdirSync(themes)) {
        if (!file.endsWith(".theme.css")) continue;
        const full = join(themes, file);
        try {
            addons.push({ type: "theme", filename: file, content: readFileSync(full, "utf8"), mtime: statSync(full).mtimeMs });
        } catch { }
    }

    return { addons, configs };
}

export function writeConfig(_: IpcMainInvokeEvent, name: string, data: string) {
    const { plugins } = ensureDirs();
    writeFileSync(join(plugins, `${safeName(name)}.config.json`), data, "utf8");
}

export async function fetchUrl(_: IpcMainInvokeEvent, url: string, init: { method?: string; headers?: Record<string, string>; body?: string; } = {}) {
    if (!/^https?:\/\//i.test(url)) throw new Error("Only http(s) urls are supported");

    const res = await fetch(url, { method: init.method, headers: init.headers, body: init.body, redirect: "follow" });
    const body = Buffer.from(await res.arrayBuffer()).toString("base64");

    return {
        status: res.status,
        statusText: res.statusText,
        url: res.url,
        headers: [...res.headers.entries()],
        body
    };
}
