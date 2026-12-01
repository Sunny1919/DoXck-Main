/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { DATA_DIR } from "@main/utils/constants";
import { ipcMain, IpcMainInvokeEvent, shell } from "electron";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "fs";
import { join, resolve, sep } from "path";

export interface RawAddon {
    type: "plugin" | "theme";
    filename: string;
    content: string;
    mtime: number;
}

// Lives next to the other DoXck data (settings, themes) instead of a folder of its own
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

export function openFolder(_: IpcMainInvokeEvent) {
    return shell.openPath(ensureDirs().base);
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

    return { addons, configs, dir: plugins };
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

// ------------------------------------------------------------ synchronous fs for plugins (require("fs")), limited to the BetterDiscord folder

function inside(path: string) {
    const base = baseDir();
    const full = resolve(path);
    if (full !== base && !full.startsWith(base + sep)) {
        throw Object.assign(new Error(`EACCES: access outside of the BetterDiscord folder is not allowed: ${path}`), { code: "EACCES" });
    }
    return full;
}

function runFs(op: string, args: any[]) {
    const [path, a, b] = args;
    switch (op) {
        case "exists": return existsSync(inside(path));
        case "mkdir": mkdirSync(inside(path), { recursive: !!a }); return;
        case "readdir": return readdirSync(inside(path));
        case "stat": {
            const st = statSync(inside(path));
            return { size: st.size, mtimeMs: st.mtimeMs, isDirectory: st.isDirectory() };
        }
        case "unlink": unlinkSync(inside(path)); return;
        case "copy": copyFileSync(inside(path), inside(a)); return;
        case "read": return readFileSync(inside(path)).toString("base64");
        case "write": {
            const data = a.kind === "b64" ? Buffer.from(a.data, "base64") : a.data;
            (b ? appendFileSync : writeFileSync)(inside(path), data);
            return;
        }
        default: throw new Error(`Unknown fs operation ${op}`);
    }
}

ipcMain.removeAllListeners("DoXckSync:BetterDiscordFs");
ipcMain.on("DoXckSync:BetterDiscordFs", (e, op: string, ...args: any[]) => {
    try {
        ensureDirs();
        e.returnValue = { ok: true, value: runFs(op, args) };
    } catch (err: any) {
        e.returnValue = { ok: false, error: { code: err?.code ?? "EIO", message: String(err?.message ?? err) } };
    }
});
