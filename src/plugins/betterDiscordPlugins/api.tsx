/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { addContextMenuPatch, NavContextMenuPatchCallback, removeContextMenuPatch } from "@api/ContextMenu";
import { Button, Switch } from "@components/index";
import { Logger } from "@utils/Logger";
import { cache, fluxStores, wreq } from "@webpack";
import { Alerts, ContextMenuApi, Menu, React, ReactDOM, showToast, useStateFromStores } from "@webpack/common";

import { Native } from "./native-bridge";

const logger = new Logger("BetterDiscordPlugins", "#8aadf4");

type AnyFn = (...args: any[]) => any;

// ---------------------------------------------------------------- Logger

const consoleFor = (level: "log" | "info" | "warn" | "error" | "debug") => (caller: string, ...msg: any[]) =>
    console[level](`%c[${caller}]`, "color:#8aadf4;font-weight:bold", ...msg);

const LoggerApi = {
    log: consoleFor("log"),
    info: consoleFor("info"),
    warn: consoleFor("warn"),
    error: consoleFor("error"),
    debug: consoleFor("debug"),
    stacktrace(caller: string, message: string, error: Error) {
        console.error(`%c[${caller}]`, "color:#8aadf4;font-weight:bold", message, error);
    }
};

// ---------------------------------------------------------------- Patcher

interface Hook { caller: string; cb: AnyFn; }
interface PatchEntry {
    obj: any;
    name: string;
    original: AnyFn;
    before: Hook[];
    after: Hook[];
    instead: Hook[];
}

const patches = new Map<any, Map<string, PatchEntry>>();

function restore(entry: PatchEntry) {
    if (entry.before.length || entry.after.length || entry.instead.length) return;
    try {
        Object.defineProperty(entry.obj, entry.name, { value: entry.original, configurable: true, writable: true, enumerable: true });
    } catch (e) {
        logger.error("Failed to restore", entry.name, e);
    }
    patches.get(entry.obj)?.delete(entry.name);
}

function getEntry(obj: any, name: string): PatchEntry {
    if (obj == null || typeof obj[name] !== "function") {
        throw new TypeError(`Patcher: ${String(name)} is not a function on the target`);
    }

    let byObj = patches.get(obj);
    if (!byObj) patches.set(obj, byObj = new Map());

    const existing = byObj.get(name);
    if (existing) return existing;

    const entry: PatchEntry = { obj, name, original: obj[name], before: [], after: [], instead: [] };

    const patched = function (this: any, ...args: any[]) {
        for (const h of entry.before) {
            try { h.cb(this, args); } catch (e) { logger.error(`before patch by ${h.caller} failed`, e); }
        }

        let call: AnyFn = (...a: any[]) => entry.original.apply(this, a);
        for (const h of [...entry.instead].reverse()) {
            const next = call;
            call = (...a: any[]) => {
                try { return h.cb(this, a, next); } catch (e) { logger.error(`instead patch by ${h.caller} failed`, e); return next(...a); }
            };
        }

        let ret = call(...args);

        for (const h of entry.after) {
            try {
                const r = h.cb(this, args, ret);
                if (r !== undefined) ret = r;
            } catch (e) { logger.error(`after patch by ${h.caller} failed`, e); }
        }
        return ret;
    };

    Object.assign(patched, entry.original);
    Object.defineProperty(patched, "toString", { value: () => entry.original.toString(), configurable: true });
    Object.defineProperty(patched, "__bdOriginal", { value: entry.original, configurable: true });

    Object.defineProperty(obj, name, { value: patched, configurable: true, writable: true, enumerable: true });
    byObj.set(name, entry);
    return entry;
}

function addHook(type: "before" | "after" | "instead", caller: string, obj: any, name: string, cb: AnyFn) {
    const entry = getEntry(obj, name);
    const hook: Hook = { caller, cb };
    entry[type].push(hook);

    return () => {
        const list = entry[type];
        const i = list.indexOf(hook);
        if (i !== -1) list.splice(i, 1);
        restore(entry);
    };
}

const PatcherApi = {
    before: (caller: string, obj: any, name: string, cb: AnyFn) => addHook("before", caller, obj, name, cb),
    after: (caller: string, obj: any, name: string, cb: AnyFn) => addHook("after", caller, obj, name, cb),
    instead: (caller: string, obj: any, name: string, cb: AnyFn) => addHook("instead", caller, obj, name, cb),
    unpatchAll(caller: string) {
        for (const byObj of [...patches.values()]) {
            for (const entry of [...byObj.values()]) {
                for (const type of ["before", "after", "instead"] as const) {
                    entry[type] = entry[type].filter(h => h.caller !== caller);
                }
                restore(entry);
            }
        }
    },
    getPatchesByCaller(caller: string) {
        const out: PatchEntry[] = [];
        for (const byObj of patches.values()) {
            for (const entry of byObj.values()) {
                if ([...entry.before, ...entry.after, ...entry.instead].some(h => h.caller === caller)) out.push(entry);
            }
        }
        return out;
    }
};

// ---------------------------------------------------------------- Webpack

type Filter = (exports: any, module: any, id: any) => boolean;
interface FindOptions { first?: boolean; defaultExport?: boolean; searchExports?: boolean; }

const isObjectLike = (v: any) => v != null && (typeof v === "object" || typeof v === "function");

function safe<T>(fn: () => T): T | undefined {
    try { return fn(); } catch { return undefined; }
}

function findModules(filter: Filter, { first = true, defaultExport = true, searchExports = false }: FindOptions = {}) {
    const results: any[] = [];

    for (const id in cache) {
        const mod = cache[id];
        const exports = safe(() => mod?.exports);
        if (!isObjectLike(exports) || exports === window || exports === document.documentElement) continue;

        if (searchExports) {
            for (const key of Object.keys(exports)) {
                const value = safe(() => exports[key]);
                if (value != null && safe(() => filter(value, mod, id))) {
                    results.push(value);
                    if (first) return results;
                }
            }
            continue;
        }

        let found: any;
        if (safe(() => filter(exports, mod, id))) found = exports;
        else {
            const def = safe(() => exports.default);
            if (isObjectLike(def) && safe(() => filter(def, mod, id))) found = defaultExport ? def : exports;
        }

        if (found !== undefined) {
            results.push(found);
            if (first) return results;
        }
    }

    return results;
}

const stringOf = (m: any) => safe(() => (typeof m === "function" ? m.toString() : m?.type?.toString?.() ?? m?.render?.toString?.() ?? "")) ?? "";

const Filters = {
    byKeys: (...keys: string[]): Filter => m => isObjectLike(m) && keys.every(k => safe(() => k in m)),
    byProps: (...keys: string[]): Filter => Filters.byKeys(...keys),
    byPrototypeKeys: (...keys: string[]): Filter => m => isObjectLike(m) && isObjectLike(m.prototype) && keys.every(k => k in m.prototype),
    byStrings: (...strs: string[]): Filter => m => {
        const s = stringOf(m);
        return !!s && strs.every(x => s.includes(x));
    },
    byDisplayName: (name: string): Filter => m => safe(() => m?.displayName === name) === true,
    byStoreName: (name: string): Filter => m => safe(() => m?.constructor?.displayName === name || m?.getName?.() === name) === true,
    bySource: (...strs: string[]): Filter => (_, __, id) => {
        const src = safe(() => wreq.m[id]?.toString()) ?? "";
        return strs.every(x => src.includes(x));
    },
    combine: (...filters: Filter[]): Filter => (e, m, id) => filters.every(f => f(e, m, id))
};

function splitOptions(args: any[]) {
    const last = args[args.length - 1];
    if (last && typeof last === "object" && !Array.isArray(last)) return [args.slice(0, -1), last] as const;
    return [args, {}] as const;
}

const WebpackApi = {
    Filters,
    getModule: (filter: Filter, opts: FindOptions = {}) => {
        const res = findModules(filter, opts);
        return opts.first === false ? res : res[0];
    },
    getModules: (filter: Filter, opts: FindOptions = {}) => findModules(filter, { ...opts, first: false }),
    getByKeys(...args: any[]) {
        const [keys, opts] = splitOptions(args);
        return WebpackApi.getModule(Filters.byKeys(...keys), opts);
    },
    getByProps(...args: any[]) {
        return WebpackApi.getByKeys(...args);
    },
    getByStrings(...args: any[]) {
        const [strs, opts] = splitOptions(args);
        return WebpackApi.getModule(Filters.byStrings(...strs), opts);
    },
    getByDisplayName: (name: string, opts: FindOptions = {}) => WebpackApi.getModule(Filters.byDisplayName(name), opts),
    getByPrototypeKeys(...args: any[]) {
        const [keys, opts] = splitOptions(args);
        return WebpackApi.getModule(Filters.byPrototypeKeys(...keys), opts);
    },
    getBySource(...args: any[]) {
        const [strs, opts] = splitOptions(args);
        return WebpackApi.getModule(Filters.bySource(...strs), opts);
    },
    getStore: (name: string) => fluxStores.get(name) ?? WebpackApi.getModule(Filters.byStoreName(name)),
    getWithKey(filter: Filter, opts: FindOptions = {}) {
        let key: string | undefined;
        const mod = findModules((e, m, id) => {
            if (!isObjectLike(e)) return false;
            for (const k of Object.keys(e)) {
                if (safe(() => filter(e[k], m, id))) { key = k; return true; }
            }
            return false;
        }, { ...opts, searchExports: false })[0];
        return mod && key ? [mod, key] as const : undefined;
    },
    waitForModule(filter: Filter, { signal, defaultExport, searchExports }: FindOptions & { signal?: AbortSignal; } = {}) {
        return new Promise<any>((resolve, reject) => {
            const start = Date.now();
            const tick = () => {
                if (signal?.aborted) return resolve(undefined);
                const found = findModules(filter, { defaultExport, searchExports })[0];
                if (found !== undefined) return resolve(found);
                if (Date.now() - start > 120_000) return reject(new Error("waitForModule timed out"));
                setTimeout(tick, 250);
            };
            tick();
        });
    }
};

// ---------------------------------------------------------------- DOM

type ElementChild = Node | string | null | undefined | false;

const DomApi = {
    get screenWidth() { return Math.max(document.documentElement.clientWidth, window.innerWidth || 0); },
    get screenHeight() { return Math.max(document.documentElement.clientHeight, window.innerHeight || 0); },

    addStyle(id: string, css: string) {
        const key = `bd-compat-${String(id).replace(/\s+/g, "-")}`;
        let el = document.getElementById(key) as HTMLStyleElement | null;
        if (!el) {
            el = document.createElement("style");
            el.id = key;
            document.head.append(el);
        }
        el.textContent = css;
    },

    removeStyle(id: string) {
        document.getElementById(`bd-compat-${String(id).replace(/\s+/g, "-")}`)?.remove();
    },

    createElement(tag: string, options: Record<string, any> = {}, ...children: ElementChild[]) {
        const el = document.createElement(tag);
        for (const [key, value] of Object.entries(options)) {
            if (value == null) continue;
            if (key === "className") el.className = value;
            else if (key === "style" && typeof value === "object") Object.assign(el.style, value);
            else if (key === "attributes" && typeof value === "object") for (const [a, v] of Object.entries(value)) el.setAttribute(a, String(v));
            else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value);
            else if (key in el) (el as any)[key] = value;
            else el.setAttribute(key, String(value));
        }
        for (const child of children.flat()) {
            if (child) el.append(child);
        }
        return el;
    },

    parseHTML(html: string, asFragment = false) {
        const tpl = document.createElement("template");
        tpl.innerHTML = html.trim();
        if (asFragment) return tpl.content;
        return tpl.content.childNodes.length > 1 ? tpl.content : tpl.content.firstChild;
    },

    onRemoved(node: Node, callback: () => void) {
        const observer = new MutationObserver(() => {
            if (!node.isConnected) {
                observer.disconnect();
                callback();
            }
        });
        observer.observe(document.body, { childList: true, subtree: true });
        return () => observer.disconnect();
    }
};

// ---------------------------------------------------------------- Data

const dataCache = new Map<string, Record<string, any>>();
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function primeConfigs(configs: Record<string, string>) {
    dataCache.clear();
    for (const [name, raw] of Object.entries(configs)) {
        try { dataCache.set(name, JSON.parse(raw)); } catch { }
    }
}

function flushConfig(name: string) {
    clearTimeout(saveTimers.get(name));
    saveTimers.set(name, setTimeout(() => {
        Native.writeConfig(name, JSON.stringify(dataCache.get(name) ?? {}, null, 4)).catch(e => logger.error("Failed to save config", name, e));
    }, 150));
}

const DataApi = {
    load(plugin: string, key: string) {
        return dataCache.get(plugin)?.[key];
    },
    save(plugin: string, key: string, value: any) {
        const data = dataCache.get(plugin) ?? {};
        data[key] = value;
        dataCache.set(plugin, data);
        flushConfig(plugin);
    },
    delete(plugin: string, key: string) {
        const data = dataCache.get(plugin);
        if (!data) return;
        delete data[key];
        flushConfig(plugin);
    },
    recache(plugin: string) {
        dataCache.delete(plugin);
    }
};

// ---------------------------------------------------------------- UI

type ToastOptions = { type?: string; timeout?: number; };

function uiToast(content: string, { type = "", timeout = 3000 }: ToastOptions = {}) {
    const variant = type === "success" ? "success" : type === "error" || type === "danger" ? "critical" : "default";
    showToast({ text: String(content), variant, duration: timeout });
}

interface ConfirmOptions {
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
    onConfirm?: () => void;
    onCancel?: () => void;
}

const UiApi = {
    showToast: uiToast,

    alert(title: any, body: any) {
        Alerts.show({ title, body, confirmText: "Okay" });
    },

    showConfirmationModal(title: any, body: any, options: ConfirmOptions = {}) {
        Alerts.show({
            title,
            body: Array.isArray(body) ? <>{body}</> : body,
            confirmText: options.confirmText ?? "Okay",
            cancelText: options.cancelText ?? "Cancel",
            confirmColor: options.danger ? "red" : undefined,
            onConfirm: options.onConfirm,
            onCancel: options.onCancel
        });
        return title;
    },

    showNotice(content: any, options: { type?: string; buttons?: { label: string; onClick(): void; }[]; timeout?: number; } = {}) {
        const colors: Record<string, string> = { info: "#4a90e2", warn: "#faa61a", warning: "#faa61a", error: "#ed4245", danger: "#ed4245", success: "#3ba55d" };
        const bar = DomApi.createElement("div", {
            style: {
                position: "fixed", top: "34px", left: "50%", transform: "translateX(-50%)", zIndex: "9999",
                padding: "10px 16px", borderRadius: "12px", color: "#fff", display: "flex", gap: "10px", alignItems: "center",
                background: colors[options.type ?? "info"] ?? colors.info, boxShadow: "0 8px 30px rgba(0,0,0,.35)"
            }
        }, typeof content === "string" ? content : (content as Node));
        for (const b of options.buttons ?? []) {
            bar.append(DomApi.createElement("button", { onclick: () => { b.onClick(); bar.remove(); }, style: { cursor: "pointer" } }, b.label));
        }
        bar.append(DomApi.createElement("button", { onclick: () => bar.remove(), style: { cursor: "pointer" } }, "✕"));
        document.body.append(bar);
        if (options.timeout) setTimeout(() => bar.remove(), options.timeout);
        return () => bar.remove();
    },

    createTooltip(node: HTMLElement, text: string) {
        node.title = text;
        return { label: text, show() { }, hide() { }, disabled: false };
    }
};

// ---------------------------------------------------------------- Context menu

// Menu parts are resolved lazily because the Discord module isn't loaded yet when this file runs
const menuPart = (name: string) => (props: any) => React.createElement((Menu as any)[name], props);

const menuPatches = new Map<AnyFn, NavContextMenuPatchCallback>();

function buildItem(config: any): any {
    const M = Menu as any;
    switch (config.type) {
        case "separator": return <M.MenuSeparator key={config.id} />;
        case "group": return <M.MenuGroup key={config.id}>{(config.items ?? []).map(buildItem)}</M.MenuGroup>;
        case "toggle": return <M.MenuCheckboxItem key={config.id} id={config.id} label={config.label} checked={!!config.checked} action={config.action} disabled={config.disabled} />;
        case "radio": return <M.MenuRadioItem key={config.id} id={config.id} group={config.group} label={config.label} checked={!!config.checked} action={config.action} disabled={config.disabled} />;
        case "custom": return config.render ?? null;
        default:
            return (
                <M.MenuItem key={config.id} id={config.id} label={config.label} color={config.danger ? "danger" : undefined} action={config.action} disabled={config.disabled} subtext={config.subtext}>
                    {config.items ? config.items.map(buildItem) : undefined}
                </M.MenuItem>
            );
    }
}

const ContextMenuApi_ = {
    patch(navId: string, cb: AnyFn) {
        const wrapped: NavContextMenuPatchCallback = (children, ...args) => cb({ props: { children } }, args[0]);
        menuPatches.set(cb, wrapped);
        addContextMenuPatch(navId, wrapped);
        return () => ContextMenuApi_.unpatch(navId, cb);
    },
    unpatch(navId: string, cb: AnyFn) {
        const wrapped = menuPatches.get(cb);
        if (!wrapped) return;
        removeContextMenuPatch(navId, wrapped);
        menuPatches.delete(cb);
    },
    buildItem,
    buildMenuChildren: (setup: any[]) => setup.map(buildItem),
    buildMenu: (setup: any[]) => (props: any) => React.createElement((Menu as any).Menu, { navId: "bd-compat", onClose: () => ContextMenuApi.closeContextMenu(), ...props }, setup.map(buildItem)),
    open(event: any, menu: any, config: any = {}) {
        return ContextMenuApi.openContextMenu(event, menu, config);
    },
    close: () => ContextMenuApi.closeContextMenu(),
    get Menu() { return (Menu as any).Menu; },
    Item: menuPart("MenuItem"),
    Group: menuPart("MenuGroup"),
    Separator: menuPart("MenuSeparator"),
    CheckboxItem: menuPart("MenuCheckboxItem"),
    RadioItem: menuPart("MenuRadioItem"),
    ControlItem: menuPart("MenuControlItem")
};

// ---------------------------------------------------------------- Utils / React

function findInTree(tree: any, filter: AnyFn | string, { walkable = null, ignore = [] }: { walkable?: string[] | null; ignore?: string[]; } = {}): any {
    const check: AnyFn = typeof filter === "string" ? (o: any) => o && o[filter] !== undefined : filter;
    const seen = new WeakSet<object>();

    const walk = (node: any): any => {
        if (node == null || typeof node !== "object") return undefined;
        if (seen.has(node)) return undefined;
        seen.add(node);
        if (check(node)) return node;

        if (Array.isArray(node)) {
            for (const item of node) {
                const r = walk(item);
                if (r !== undefined) return r;
            }
            return undefined;
        }

        for (const key of walkable ?? Object.keys(node)) {
            if (ignore.includes(key)) continue;
            const r = walk(safe(() => node[key]));
            if (r !== undefined) return r;
        }
        return undefined;
    };

    return walk(tree);
}

function deepExtend(target: any, ...sources: any[]) {
    for (const source of sources) {
        if (!source || typeof source !== "object") continue;
        for (const key of Object.keys(source)) {
            const value = source[key];
            if (value && typeof value === "object" && !Array.isArray(value)) {
                if (!target[key] || typeof target[key] !== "object") target[key] = {};
                deepExtend(target[key], value);
            } else target[key] = value;
        }
    }
    return target;
}

const UtilsApi = {
    findInTree,
    extend: deepExtend,
    className(...args: any[]) {
        const out: string[] = [];
        for (const a of args) {
            if (!a) continue;
            if (typeof a === "string") out.push(a);
            else if (Array.isArray(a)) out.push(UtilsApi.className(...a));
            else if (typeof a === "object") for (const [k, v] of Object.entries(a)) if (v) out.push(k);
        }
        return out.join(" ");
    },
    debounce(fn: AnyFn, delay: number) {
        let timer: ReturnType<typeof setTimeout>;
        return function (this: any, ...args: any[]) {
            clearTimeout(timer);
            timer = setTimeout(() => fn.apply(this, args), delay);
        };
    },
    formatString: (str: string, vars: Record<string, any>) => str.replace(/\{\{([^}]+)\}\}/g, (m, k) => (k in vars ? String(vars[k]) : m)),
    getNestedValue: (obj: any, path: string) => path.split(".").reduce((o, k) => o?.[k], obj),
    escapeHTML: (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c] as string)),
    semverCompare(a: string, b: string) {
        const pa = a.replace(/^v/, "").split(".").map(Number);
        const pb = b.replace(/^v/, "").split(".").map(Number);
        for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
            const d = (pa[i] || 0) - (pb[i] || 0);
            if (d) return d > 0 ? 1 : -1;
        }
        return 0;
    }
};

const getInternalInstance = (node: any) => node?.[Object.keys(node ?? {}).find(k => k.startsWith("__reactFiber$")) as string];

const ReactUtilsApi = {
    getInternalInstance,
    getOwnerInstance(node: any, { include, exclude = ["Popout", "Tooltip", "Scroller", "BackgroundFlash"], filter = (_: any) => _ }: { include?: string[]; exclude?: string[]; filter?: AnyFn; } = {}) {
        if (node == null) return null;
        let fiber = getInternalInstance(node);
        while (fiber?.return) {
            fiber = fiber.return;
            const inst = fiber.stateNode;
            if (inst && !(inst instanceof HTMLElement) && typeof inst === "object") {
                const name = fiber.type?.displayName ?? fiber.type?.name ?? "";
                if (exclude.includes(name)) continue;
                if (include && !include.includes(name)) continue;
                if (filter(inst)) return inst;
            }
        }
        return null;
    },
    wrapElement(element: HTMLElement) {
        return class Wrapped extends React.Component {
            ref = React.createRef<HTMLDivElement>();
            componentDidMount() { this.ref.current?.append(element); }
            render() { return <div className="bd-wrapped-element" ref={this.ref} />; }
        };
    }
};

const HooksApi = {
    useStateFromStores,
    useForceUpdate() {
        const [, set] = React.useReducer((x: number) => x + 1, 0);
        return set as () => void;
    }
};

// ---------------------------------------------------------------- Net

const NetApi = {
    async fetch(url: string, options: RequestInit & { body?: any; } = {}) {
        const headers: Record<string, string> = {};
        new Headers(options.headers as any).forEach((v, k) => headers[k] = v);
        const res = await Native.fetchUrl(url, {
            method: options.method,
            headers,
            body: typeof options.body === "string" ? options.body : undefined
        });
        const bytes = Uint8Array.from(atob(res.body), c => c.charCodeAt(0));
        const response = new Response(res.status === 204 || res.status === 304 ? null : bytes, {
            status: res.status,
            statusText: res.statusText,
            headers: res.headers as [string, string][]
        });
        Object.defineProperty(response, "url", { value: res.url });
        return response;
    }
};

// ---------------------------------------------------------------- Addon manager hook (filled in by manager.ts)

export interface AddonAccess {
    isEnabled(type: "plugin" | "theme", name: string): boolean;
    enable(type: "plugin" | "theme", name: string): void;
    disable(type: "plugin" | "theme", name: string): void;
    toggle(type: "plugin" | "theme", name: string): void;
    get(type: "plugin" | "theme", name: string): any;
    getAll(type: "plugin" | "theme"): any[];
    reload(type: "plugin" | "theme", name: string): void;
}

let addons: AddonAccess | undefined;
export const setAddonAccess = (a: AddonAccess | undefined) => { addons = a; };

const addonApi = (type: "plugin" | "theme") => ({
    isEnabled: (name: string) => !!addons?.isEnabled(type, name),
    enable: (name: string) => addons?.enable(type, name),
    disable: (name: string) => addons?.disable(type, name),
    toggle: (name: string) => addons?.toggle(type, name),
    get: (name: string) => addons?.get(type, name),
    getAll: () => addons?.getAll(type) ?? [],
    reload: (name: string) => addons?.reload(type, name)
});

// ---------------------------------------------------------------- BdApi

const bindCaller = <T extends Record<string, AnyFn>>(api: T, caller: string) =>
    Object.fromEntries(Object.entries(api).map(([k, fn]) => [k, (...args: any[]) => fn(caller, ...args)]));

const staticApi = {
    version: "1.14.6",
    React,
    ReactDOM,
    Patcher: PatcherApi,
    Webpack: WebpackApi,
    DOM: DomApi,
    Data: DataApi,
    UI: UiApi,
    ContextMenu: ContextMenuApi_,
    Utils: UtilsApi,
    ReactUtils: ReactUtilsApi,
    Hooks: HooksApi,
    Net: NetApi,
    Logger: LoggerApi,
    Components: { Button, Switch, ErrorBoundary: (props: any) => <>{props.children}</> },
    Plugins: addonApi("plugin"),
    Themes: addonApi("theme"),
    get settings() { return {}; },

    // legacy top-level helpers
    loadData: DataApi.load,
    saveData: DataApi.save,
    deleteData: DataApi.delete,
    getData: DataApi.load,
    setData: DataApi.save,
    injectCSS: DomApi.addStyle,
    clearCSS: DomApi.removeStyle,
    showToast: uiToast,
    alert: UiApi.alert,
    showConfirmationModal: UiApi.showConfirmationModal,
    findModule: (filter: Filter) => WebpackApi.getModule(filter),
    findAllModules: (filter: Filter) => WebpackApi.getModules(filter),
    findModuleByProps: (...props: string[]) => WebpackApi.getByKeys(...props),
    findModuleByDisplayName: (name: string) => WebpackApi.getByDisplayName(name),
    getInternalInstance,
    getOwnerInstance: ReactUtilsApi.getOwnerInstance,
    suppressErrors: (fn: AnyFn, message = "") => (...args: any[]) => { try { return fn(...args); } catch (e) { logger.error(message, e); } },
    monkeyPatch(obj: any, name: string, opts: { before?: AnyFn; after?: AnyFn; instead?: AnyFn; once?: boolean; displayName?: string; }) {
        const caller = opts.displayName ?? "monkeyPatch";
        const cancels: (() => void)[] = [];
        const cancelAll = () => cancels.forEach(c => c());
        const wrap = (cb: AnyFn) => (self: any, args: any[], extra?: any) => {
            const r = cb({ thisObject: self, methodArguments: args, originalMethod: PatcherApi.getPatchesByCaller(caller)[0]?.original, returnValue: extra, cancelPatch: cancelAll });
            if (opts.once) cancelAll();
            return r;
        };
        if (opts.before) cancels.push(PatcherApi.before(caller, obj, name, wrap(opts.before)));
        if (opts.after) cancels.push(PatcherApi.after(caller, obj, name, (self: any, args: any[], ret: any) => wrap(opts.after!)(self, args, ret)));
        if (opts.instead) cancels.push(PatcherApi.instead(caller, obj, name, (self: any, args: any[], original: AnyFn) => opts.instead!({ thisObject: self, methodArguments: args, originalMethod: original, cancelPatch: cancelAll })));
        return cancelAll;
    }
};

export function createBdApi() {
    // `new BdApi("PluginName")` returns an instance whose helpers already know the caller
    class BdApi {
        Patcher: any;
        Data: any;
        Logger: any;

        constructor(caller: string) {
            this.Patcher = bindCaller(PatcherApi, caller);
            this.Data = {
                load: (key: string) => DataApi.load(caller, key),
                save: (key: string, value: any) => DataApi.save(caller, key, value),
                delete: (key: string) => DataApi.delete(caller, key),
                recache: () => DataApi.recache(caller)
            };
            this.Logger = bindCaller(LoggerApi, caller);
        }

        get Webpack() { return WebpackApi; }
        get DOM() { return DomApi; }
        get UI() { return UiApi; }
        get ContextMenu() { return ContextMenuApi_; }
        get Utils() { return UtilsApi; }
        get ReactUtils() { return ReactUtilsApi; }
        get Hooks() { return HooksApi; }
        get Net() { return NetApi; }
        get Components() { return staticApi.Components; }
        get React() { return React; }
        get ReactDOM() { return ReactDOM; }
    }

    // static members must not clobber the instance fields defined above
    for (const key of Object.keys(staticApi)) {
        Object.defineProperty(BdApi, key, Object.getOwnPropertyDescriptor(staticApi, key)!);
    }

    return BdApi;
}
export const unpatchAllFor = PatcherApi.unpatchAll;
