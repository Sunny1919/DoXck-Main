/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Port of BetterDiscord's BdApi.Webpack (src/betterdiscord/webpack + api/webpack.ts) on top of DoXck's webpack cache

import { Logger } from "@utils/Logger";
import { cache, fluxStores, wreq } from "@webpack";

const logger = new Logger("BetterDiscordPlugins", "#8aadf4");

type AnyFn = (...args: any[]) => any;
type ModuleFilter = (exports: any, module: any, id: any) => any;

export interface WebpackOptions {
    first?: boolean;
    defaultExport?: boolean;
    searchExports?: boolean;
    searchDefault?: boolean;
    raw?: boolean;
    withKey?: boolean;
    fatal?: boolean;
    map?: Record<string, AnyFn>;
    mapDeclarations?: boolean;
    declarationFilter?: AnyFn;
    signal?: AbortSignal;
}

const TypedArray = Object.getPrototypeOf(Uint8Array);

function shouldSkipModule(exports: any) {
    if (!(typeof exports === "object" || typeof exports === "function")) return true;
    if (!exports) return true;
    if (exports.TypedArray) return true;
    if (exports === window) return true;
    if (exports === document.documentElement) return true;
    if (exports[Symbol.toStringTag] === "DOMTokenList") return true;
    if (exports === Symbol) return true;
    if (exports instanceof Window) return true;
    if (exports instanceof TypedArray) return true;
    if ((exports.$$loader && exports.$$baseObject) || (exports.Z?.$$loader && exports.Z?.$$baseObject)) return true;
    return false;
}

function getDefaultKey(module: any): string | undefined {
    const { exports } = module;
    if ("A" in exports) return "A";
    if ("Ay" in exports) return "Ay";
    if (exports.__esModule && "default" in exports) return "default";
}

const hasThrown = new WeakSet<AnyFn>();

// also refuses to hand out token/email modules, like BetterDiscord does
function wrapModuleFilter(filter: ModuleFilter): ModuleFilter {
    return (exports, module, id) => {
        try {
            if (exports instanceof Window) return false;
            if (exports?.default?.remove && exports?.default?.set && exports?.default?.clear && exports?.default?.get && !exports?.default?.sort) return false;
            if (exports.remove && exports.set && exports.clear && exports.get && !exports.sort) return false;
            if (exports?.default?.getToken || exports?.default?.getEmail || exports?.default?.showToken) return false;
            if (exports.getToken || exports.getEmail || exports.showToken) return false;
            return filter(exports, module, id);
        } catch (e) {
            if (!hasThrown.has(filter)) logger.warn("Module filter threw an exception", e);
            hasThrown.add(filter);
            return false;
        }
    };
}

function getDeclaration(module: any, filter: AnyFn, withKey: boolean) {
    // module.declarations is added by the plugin's webpack patch; without it only the exports can be searched
    const declarations = module.declarations ?? module.exports;
    for (const name of Object.keys(declarations)) {
        let value: any;
        try { value = declarations[name]; } catch { continue; }
        try {
            if (!filter(value)) continue;
        } catch { continue; }
        return withKey ? [declarations, name] : value;
    }
}

function mapObject(module: any, mappers: Record<string, AnyFn>) {
    const mapped = Object.create(null);

    for (const searchKey of Object.keys(module)) {
        for (const key of Object.keys(mappers)) {
            if (Object.prototype.hasOwnProperty.call(mapped, key)) continue;
            let matches = false;
            try { matches = !!mappers[key](module[searchKey]); } catch { }

            if (matches) {
                Object.defineProperty(mapped, key, {
                    get: () => module[searchKey],
                    set: value => { module[searchKey] = value; },
                    enumerable: true,
                    configurable: false
                });
            }
        }
    }

    for (const key of Object.keys(mappers)) {
        if (!Object.prototype.hasOwnProperty.call(mapped, key)) {
            Object.defineProperty(mapped, key, { value: undefined, enumerable: true, configurable: false });
        }
    }

    return mapped;
}

function getMatched(module: any, filter: ModuleFilter, options: WebpackOptions): any {
    const { defaultExport = true, searchExports = false, searchDefault = true, raw = false, withKey = false, map, mapDeclarations } = options;

    let exports: any;
    try { exports = module.exports; } catch { return; }
    if (shouldSkipModule(exports)) return;

    if (filter(exports, module, module.id)) {
        if (options.declarationFilter) return getDeclaration(module, options.declarationFilter, withKey);
        if (map) return mapObject(mapDeclarations ? module.declarations ?? exports : exports, map);
        return raw ? module : withKey ? [module, "exports"] : exports;
    }

    if (!searchExports && !searchDefault) return;

    let defaultKey: string | undefined;
    const searchKeys: string[] = [];
    if (searchExports) searchKeys.push(...Object.keys(exports));
    else if (searchDefault && (defaultKey = getDefaultKey(module))) searchKeys.push(defaultKey);

    for (const key of searchKeys) {
        let exported: any;
        try { exported = exports[key]; } catch { continue; }

        if (shouldSkipModule(exported)) continue;

        if (filter(exported, module, module.id)) {
            if (options.declarationFilter) return getDeclaration(module, options.declarationFilter, withKey);
            if (map) return mapObject(raw ? exports : exported, map);
            if (raw) return module;
            if (!defaultExport && defaultKey === key) return withKey ? [module, "exports"] : exports;
            return withKey ? [exports, key] : exported;
        }
    }
}

function getModule(filter: ModuleFilter, options: WebpackOptions = {}) {
    filter = wrapModuleFilter(filter);

    for (const id of Object.keys(cache)) {
        const matched = getMatched(cache[id], filter, options);
        if (matched !== undefined) return matched;
    }

    if (options.fatal) throw new Error("Module search failed!");
}

function getAllModules(filter: ModuleFilter, options: WebpackOptions = {}) {
    const { defaultExport = true, searchExports = false, searchDefault = true, raw = false, fatal = false, withKey = false, map } = options;
    filter = wrapModuleFilter(filter);
    const found: any[] = [];

    for (const id of Object.keys(cache)) {
        const module = cache[id];
        let exports: any;
        try { exports = module.exports; } catch { continue; }
        if (shouldSkipModule(exports)) continue;

        if (filter(exports, module, module.id)) {
            if (options.declarationFilter) {
                const declared = getDeclaration(module, options.declarationFilter, withKey);
                if (declared !== undefined) found.push(declared);
            } else if (map) found.push(mapObject(exports, map));
            else found.push(raw ? module : withKey ? [module, "exports"] : exports);
        }

        if (!searchExports && !searchDefault) continue;

        let defaultKey: string | undefined;
        const searchKeys: string[] = [];
        if (searchExports) searchKeys.push(...Object.keys(exports));
        else if (searchDefault && (defaultKey = getDefaultKey(module))) searchKeys.push(defaultKey);

        for (const key of searchKeys) {
            let exported: any;
            try { exported = exports[key]; } catch { continue; }
            if (shouldSkipModule(exported)) continue;

            if (filter(exported, module, module.id)) {
                if (options.declarationFilter) {
                    const declared = getDeclaration(module, options.declarationFilter, withKey);
                    if (declared !== undefined) found.push(declared);
                    continue;
                }
                if (!defaultExport && defaultKey === key) {
                    found.push(map ? mapObject(exports, map) : withKey ? [module, "exports"] : exports);
                    continue;
                }
                found.push(map ? mapObject(raw ? exports : exported, map) : raw ? module : withKey ? [exports, key] : exported);
            }
        }
    }

    if (fatal && found.length === 0) throw new Error("Module search failed!");
    return found;
}

// ------------------------------------------------------------ filters

const assign = <T extends AnyFn>(fn: T, args: any): T => Object.assign(fn, { [Symbol.for("BetterDiscord.Filter")]: args });

const byKeys = (props: readonly string[], filter: AnyFn = m => m) => assign((module: any) => {
    if (!module) return false;
    if (typeof module !== "object" && typeof module !== "function") return false;
    const component = filter(module);
    if (!component) return false;
    for (const p of props) if (!(p in component)) return false;
    return true;
}, { props, filter });

const byPrototypeKeys = (fields: readonly string[], filter: AnyFn = m => m) => assign((module: any) => {
    if (!module) return false;
    if (typeof module !== "object" && typeof module !== "function") return false;
    const component = filter(module);
    if (!component?.prototype) return false;
    for (const f of fields) if (!(f in component.prototype)) return false;
    return true;
}, { fields, filter });

const byRegex = (search: RegExp, filter: AnyFn = m => m) => assign((module: any) => {
    const method = filter(module);
    if (!method) return false;
    let str = "";
    try { str = method.toString([]); } catch { str = String(method); }
    return str.search(search) !== -1;
}, { search, filter });

const bySource = (...searches: Array<string | RegExp>) => assign((_: any, module: any) => {
    const id = module?.id;
    if (!id) return false;

    let source: string;
    try { source = wreq.m[id].toString(); } catch { return false; }
    if (!source) return false;

    for (const search of searches) {
        if (typeof search === "string") {
            if (!source.includes(search)) return false;
        } else if (!search.test(source)) return false;
    }
    return true;
}, { searches });

const byStrings = (...strings: string[]) => assign((module: any) => {
    if (typeof module !== "function") return false;
    try {
        const str = String(module);
        return strings.every(s => str.includes(s));
    } catch {
        return false;
    }
}, { strings });

const byDisplayName = (name: string) => assign((module: any) => module && module.displayName === name, { name });
const byStoreName = (name: string) => assign((module: any) => module?._dispatchToken && module?.getName?.() === name, { name });

const byDestructure = (...properties: string[]) => assign((module: any) => {
    if (typeof module !== "function") return false;
    const str = String(module);
    let end = str.indexOf("}=");

    while (end !== -1) {
        const start = str.lastIndexOf("{", end);
        if (start !== -1) {
            const names = str.substring(start + 1, end).split(",").map(p => p.split(":")[0].split("=")[0].trim());
            if (properties.every(p => names.includes(p))) return true;
        }
        end = str.indexOf("}=", end + 2);
    }
    return false;
}, { properties });

const combine = (...filters: ModuleFilter[]) => assign((e: any, m: any, id: any) => filters.every(f => f(e, m, id)), { filters });
const not = (filter: ModuleFilter) => assign((e: any, m: any, id: any) => !filter(e, m, id), { filter });

// ------------------------------------------------------------ stores

export function getStore(name: string) {
    return fluxStores.get(name) ?? getModule(byStoreName(name));
}

export const Stores = new Proxy({} as Record<string, any>, {
    ownKeys: () => [...fluxStores.keys()].filter(k => k.length > 3),
    getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
    get(target, key: string) {
        if (typeof key !== "string") return undefined;
        if (target[key] === undefined) target[key] = getStore(key);
        return target[key];
    },
    set() {
        throw new Error("[Webpack~Stores] Setting stores is not allowed.");
    }
});

// ------------------------------------------------------------ public API

type OptionArgs<T> = [...T[], WebpackOptions] | T[];

function getOptions<T>(args: OptionArgs<T>): [T[], WebpackOptions] {
    const list = [...args] as any[];
    const last = list[list.length - 1];
    if (list.length > 1 && typeof last === "object" && last !== null && !Array.isArray(last) && !(last instanceof RegExp)) {
        return [list.slice(0, -1), last];
    }
    return [list, {}];
}

function withFirst(filter: ModuleFilter, options: WebpackOptions) {
    if (options.first === false) return getAllModules(filter, options);
    return getModule(filter, options);
}

function getById(id: PropertyKey, { raw, fatal }: WebpackOptions = {}) {
    const module = cache[id as any];
    if (!shouldSkipModule(module?.exports)) return raw ? module : module.exports;
    if (fatal) throw new Error("Module search failed!");
}

function getMangled(filter: ModuleFilter | string | RegExp | Array<string | RegExp> | number, mappers: Record<string, AnyFn>, options: WebpackOptions = {}) {
    let finalFilter: ModuleFilter;
    if (typeof filter === "string" || filter instanceof RegExp) finalFilter = bySource(filter);
    else if (Array.isArray(filter)) finalFilter = bySource(...filter);
    else if (typeof filter === "number") finalFilter = () => false;
    else finalFilter = filter;

    options.raw ??= options.mapDeclarations ?? false;

    let module = typeof filter === "number" ? getById(filter, options) : getModule(finalFilter, options);
    if (!module) return {};
    if (options.raw) module = options.mapDeclarations ? module.declarations ?? module.exports : module.exports;

    return mapObject(module, mappers);
}

function getLazy(filter: ModuleFilter, options: WebpackOptions = {}) {
    return new Promise<any>(resolve => {
        const attempt = () => {
            if (options.signal?.aborted) return resolve(undefined);
            const found = getModule(filter, options);
            if (found !== undefined) return resolve(found);
            setTimeout(attempt, 250);
        };
        attempt();
    });
}

function getBulk(...queries: Array<WebpackOptions & { filter: ModuleFilter; all?: boolean; }>) {
    return queries.map(({ filter, all, ...options }) => all ? getAllModules(filter, options) : getModule(filter, options));
}

export const WebpackApi = {
    get modules() {
        return new Proxy({} as Record<PropertyKey, any>, {
            ownKeys: () => Object.keys(wreq.m),
            getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
            get: (_, k) => wreq.m[k as any]
        });
    },

    Stores,

    Filters: {
        byKeys: (...keys: string[]) => byKeys(keys),
        byProps: (...keys: string[]) => byKeys(keys),
        byPrototypeKeys: (...props: string[]) => byPrototypeKeys(props),
        byRegex: (regex: RegExp) => byRegex(regex),
        bySource,
        byStrings,
        byDisplayName,
        byStoreName,
        byDestructure,
        combine,
        not,
        byComponentType: (filter: AnyFn) => (exports: any) => {
            const component = exports?.type ?? exports?.render ?? exports;
            return typeof component === "function" && filter(component);
        }
    },

    getModule: (filter: ModuleFilter, options: WebpackOptions = {}) => withFirst(filter, options),
    getModules: (filter: ModuleFilter, options: WebpackOptions = {}) => getAllModules(filter, options),
    getWithKey(filter: AnyFn, options: WebpackOptions = {}) {
        const target = getModule(m => Object.values(m).some(filter), options);
        return target && [target, Object.keys(target).find(k => filter(target[k]))];
    },

    getBulk,
    getBulkKeyed(queries: Record<string, any>) {
        const result = getBulk(...Object.values(queries));
        return Object.fromEntries(Object.keys(queries).map((k, i) => [k, result[i]]));
    },

    waitForModule: getLazy,

    getByRegex: (regex: RegExp, options: WebpackOptions = {}) => withFirst(byRegex(regex), options),
    getAllByRegex: (regex: RegExp, options: WebpackOptions = {}) => getAllModules(byRegex(regex), options),

    getMangled,
    getMangledProxy: (...args: Parameters<typeof getMangled>) => getMangled(...args),

    getByPrototypeKeys(...args: OptionArgs<string>) {
        const [keys, options] = getOptions(args);
        return withFirst(byPrototypeKeys(keys), options);
    },
    getAllByPrototypeKeys(...args: OptionArgs<string>) {
        const [keys, options] = getOptions(args);
        return getAllModules(byPrototypeKeys(keys), options);
    },

    getByKeys(...args: OptionArgs<string>) {
        const [keys, options] = getOptions(args);
        return withFirst(byKeys(keys), options);
    },
    getByProps(...args: OptionArgs<string>) {
        return WebpackApi.getByKeys(...args);
    },
    getAllByKeys(...args: OptionArgs<string>) {
        const [keys, options] = getOptions(args);
        return getAllModules(byKeys(keys), options);
    },

    getByStrings(...args: OptionArgs<string>) {
        const [strings, options] = getOptions(args);
        return withFirst(byStrings(...strings), options);
    },
    getAllByStrings(...args: OptionArgs<string>) {
        const [strings, options] = getOptions(args);
        return getAllModules(byStrings(...strings), options);
    },

    getBySource(...args: OptionArgs<string | RegExp>) {
        const [searches, options] = getOptions(args);
        return withFirst(bySource(...searches), options);
    },
    getAllBySource(...args: OptionArgs<string | RegExp>) {
        const [searches, options] = getOptions(args);
        return getAllModules(bySource(...searches), options);
    },

    getByDisplayName: (name: string, options: WebpackOptions = {}) => withFirst(byDisplayName(name), options),

    getStore,
    getById,
    getProxy(filter: ModuleFilter, options: WebpackOptions = {}) {
        let value: any;
        let resolved = false;
        const resolve = () => {
            if (!resolved) {
                value = getModule(filter, { ...options, fatal: true });
                resolved = true;
            }
            return value;
        };
        return new Proxy({}, {
            get: (_, k) => resolve()[k],
            set: (_, k, v) => { resolve()[k] = v; return true; },
            has: (_, k) => k in resolve(),
            ownKeys: () => Reflect.ownKeys(resolve()),
            getOwnPropertyDescriptor: (_, k) => Reflect.getOwnPropertyDescriptor(resolve(), k)
        });
    }
};
