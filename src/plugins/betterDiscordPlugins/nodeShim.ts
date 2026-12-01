/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// require() for BetterDiscord plugins: the Node modules plugins commonly ask for, backed by the main process where needed

const CHANNEL = "DoXckSync:BetterDiscordFs";

type AnyFn = (...args: any[]) => any;

// ------------------------------------------------------------ Buffer

const toBase64 = (bytes: Uint8Array) => {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
};
const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

class BufferImpl extends Uint8Array {
    toString(encoding = "utf8") {
        if (encoding === "base64") return toBase64(this);
        if (encoding === "hex") return [...this].map(b => b.toString(16).padStart(2, "0")).join("");
        return new TextDecoder().decode(this);
    }
}

const wrap = (bytes: Uint8Array) => new BufferImpl(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.length);

export const BufferShim = {
    from(data: any, encoding?: string) {
        let bytes: Uint8Array;
        if (typeof data === "string") {
            if (encoding === "base64") bytes = fromBase64(data);
            else if (encoding === "hex") bytes = Uint8Array.from(data.match(/../g)?.map(h => parseInt(h, 16)) ?? []);
            else bytes = new TextEncoder().encode(data);
        } else if (data instanceof ArrayBuffer) bytes = new Uint8Array(data);
        else bytes = Uint8Array.from(data as ArrayLike<number>);
        return wrap(bytes);
    },

    alloc(size: number, fill = 0) {
        const b = new BufferImpl(size);
        if (fill) b.fill(fill);
        return b;
    },

    isBuffer: (v: any) => v instanceof BufferImpl,

    concat(list: Uint8Array[]) {
        const out = new BufferImpl(list.reduce((n, b) => n + b.length, 0));
        let offset = 0;
        for (const b of list) { out.set(b, offset); offset += b.length; }
        return out;
    }
};

// ------------------------------------------------------------ path

const norm = (p: string) => p.replace(/\\/g, "/");

function normalizeParts(path: string) {
    const abs = /^([a-zA-Z]:)?\//.test(path);
    const drive = path.match(/^[a-zA-Z]:/)?.[0] ?? "";
    const out: string[] = [];
    for (const part of path.replace(/^[a-zA-Z]:/, "").split("/")) {
        if (!part || part === ".") continue;
        if (part === "..") { if (out.length && out[out.length - 1] !== "..") out.pop(); else if (!abs) out.push(".."); } else out.push(part);
    }
    return (drive + (abs ? "/" : "") + out.join("/")) || ".";
}

export const pathShim = {
    sep: "/",
    delimiter: ";",
    normalize: (p: string) => normalizeParts(norm(p)),
    join: (...p: string[]) => normalizeParts(norm(p.filter(Boolean).join("/"))),
    resolve: (...p: string[]) => normalizeParts(norm(p.filter(Boolean).join("/"))),
    isAbsolute: (p: string) => /^([a-zA-Z]:)?[\\/]/.test(p),
    basename: (p: string, ext?: string) => {
        const b = norm(p).split("/").pop() ?? "";
        return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b;
    },
    dirname: (p: string) => norm(p).split("/").slice(0, -1).join("/") || ".",
    extname: (p: string) => norm(p).split("/").pop()?.match(/(?<!^)\.[^.]*$/)?.[0] ?? "",
    parse(p: string) {
        const base = pathShim.basename(p);
        const ext = pathShim.extname(p);
        return { root: "", dir: pathShim.dirname(p), base, ext, name: ext ? base.slice(0, -ext.length) : base };
    }
};

// ------------------------------------------------------------ fs (runs in the main process, limited to the BetterDiscord folder)

function call(op: string, ...args: any[]) {
    const res = DoXckNative.native.pluginSync(CHANNEL, op, ...args) as { ok: boolean; value?: any; error?: { code: string; message: string; }; };
    if (!res.ok) {
        const err: any = new Error(res.error?.message ?? "fs error");
        err.code = res.error?.code;
        throw err;
    }
    return res.value;
}

const encodingOf = (opts: any) => typeof opts === "string" ? opts : opts?.encoding;

function encodeData(data: any) {
    if (typeof data === "string") return { kind: "text", data };
    return { kind: "b64", data: toBase64(data instanceof Uint8Array ? data : new Uint8Array(data)) };
}

const callbackify = (fn: AnyFn) => (...args: any[]) => {
    const cb = typeof args[args.length - 1] === "function" ? args.pop() : undefined;
    setTimeout(() => {
        try {
            const result = fn(...args);
            cb?.(null, result);
        } catch (e) {
            cb?.(e);
        }
    }, 0);
};

function makeStat(raw: { size: number; mtimeMs: number; isDirectory: boolean; }) {
    return {
        size: raw.size,
        mtimeMs: raw.mtimeMs,
        mtime: new Date(raw.mtimeMs),
        isDirectory: () => raw.isDirectory,
        isFile: () => !raw.isDirectory
    };
}

const fsSync = {
    existsSync: (p: string) => { try { return call("exists", p); } catch { return false; } },
    mkdirSync: (p: string, opts?: any) => call("mkdir", p, opts?.recursive !== false),
    readdirSync: (p: string) => call("readdir", p) as string[],
    statSync: (p: string) => makeStat(call("stat", p)),
    unlinkSync: (p: string) => call("unlink", p),
    copyFileSync: (a: string, b: string) => call("copy", a, b),
    readFileSync(p: string, opts?: any) {
        const encoding = encodingOf(opts);
        const raw = call("read", p) as string; // base64
        const bytes = BufferShim.from(raw, "base64");
        return encoding ? bytes.toString(encoding === "utf-8" ? "utf8" : encoding) : bytes;
    },
    writeFileSync: (p: string, data: any) => call("write", p, encodeData(data), false),
    appendFileSync: (p: string, data: any) => call("write", p, encodeData(data), true)
};

export const fsShim: Record<string, any> = {
    ...fsSync,
    readFile: callbackify(fsSync.readFileSync),
    writeFile: callbackify(fsSync.writeFileSync),
    appendFile: callbackify(fsSync.appendFileSync),
    unlink: callbackify(fsSync.unlinkSync),
    readdir: callbackify(fsSync.readdirSync),
    stat: callbackify(fsSync.statSync),
    mkdir: callbackify(fsSync.mkdirSync),
    copyFile: callbackify(fsSync.copyFileSync),
    exists: (p: string, cb: AnyFn) => setTimeout(() => cb(fsSync.existsSync(p)), 0),
    access: callbackify((p: string) => { if (!fsSync.existsSync(p)) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" }); })
};

const promisify = (fn: AnyFn) => (...args: any[]) => new Promise((resolve, reject) => fn(...args, (e: any, r: any) => e ? reject(e) : resolve(r)));
fsShim.promises = {
    readFile: promisify(fsShim.readFile),
    writeFile: promisify(fsShim.writeFile),
    appendFile: promisify(fsShim.appendFile),
    unlink: promisify(fsShim.unlink),
    readdir: promisify(fsShim.readdir),
    stat: promisify(fsShim.stat),
    mkdir: promisify(fsShim.mkdir),
    copyFile: promisify(fsShim.copyFile),
    access: promisify(fsShim.access)
};

// ------------------------------------------------------------ network

async function fetchBuffer(url: string, init: any) {
    const res = await DoXckNative.pluginHelpers.BetterDiscordPlugins.fetchUrl(url, init);
    return res as { status: number; statusText: string; url: string; headers: [string, string][]; body: string; };
}

function requestShim(input: any, maybeCb?: AnyFn) {
    const opts = typeof input === "string" ? { url: input } : input;
    const cb = typeof maybeCb === "function" ? maybeCb : opts.callback;
    const done = fetchBuffer(opts.url ?? opts.uri, { method: opts.method, headers: opts.headers, body: typeof opts.body === "string" ? opts.body : undefined });

    done.then(res => {
        const bytes = BufferShim.from(res.body, "base64");
        const body = opts.encoding === null ? bytes : bytes.toString();
        cb?.(null, { statusCode: res.status, statusMessage: res.statusText, headers: Object.fromEntries(res.headers), body }, body);
    }).catch(e => cb?.(e));
    return { abort() { } };
}
requestShim.get = (input: any, cb?: AnyFn) => requestShim(input, cb);

const MIME: Record<string, string> = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml",
    mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav",
    json: "application/json", txt: "text/plain", html: "text/html", css: "text/css", js: "text/javascript", pdf: "application/pdf"
};

const urlShim = {
    parse(str: string) {
        const u = new URL(str, "http://localhost");
        return {
            href: u.href, protocol: u.protocol, host: u.host, hostname: u.hostname, port: u.port,
            pathname: u.pathname, search: u.search, query: u.search.slice(1), hash: u.hash, path: u.pathname + u.search
        };
    },
    URL,
    URLSearchParams
};

// ------------------------------------------------------------ events

export class EventEmitterShim {
    private handlers = new Map<string, Set<AnyFn>>();

    on(e: string, f: AnyFn) {
        if (!this.handlers.has(e)) this.handlers.set(e, new Set());
        this.handlers.get(e)!.add(f);
        return this;
    }
    addListener = this.on;

    off(e: string, f: AnyFn) {
        this.handlers.get(e)?.delete(f);
        return this;
    }
    removeListener = this.off;

    once(e: string, f: AnyFn) {
        const wrapper = (...a: any[]) => { this.off(e, wrapper); f(...a); };
        return this.on(e, wrapper);
    }

    emit(e: string, ...a: any[]) {
        this.handlers.get(e)?.forEach(f => f(...a));
        return !!this.handlers.get(e)?.size;
    }
}

// ------------------------------------------------------------ the rest

const electronShim = {
    shell: {
        openExternal: (url: string) => DoXckNative.native.openExternal(url),
        openPath: (path: string) => DoXckNative.native.openExternal(`file:///${path.replace(/\\/g, "/")}`)
    },
    clipboard: {
        writeText: (text: string) => navigator.clipboard.writeText(text),
        readText: () => navigator.clipboard.readText(),
        write(data: { text?: string; image?: any; }) {
            if (data.text) return navigator.clipboard.writeText(data.text);
            throw new Error("Writing images to the clipboard from a path is not supported by DoXck");
        }
    },
    nativeImage: {
        createFromBuffer: (buffer: Uint8Array) => ({ buffer })
    },
    remote: {
        dialog: {
            showSaveDialog: async () => { throw new Error("electron.remote.dialog is not supported by DoXck"); },
            showOpenDialog: async () => { throw new Error("electron.remote.dialog is not supported by DoXck"); }
        }
    }
};

const httpShim = {
    createServer: () => ({
        listen: (_port: number, _host: string, cb?: AnyFn) => cb?.(new Error("Running an http server is not supported by DoXck")),
        close: () => { },
        on: () => { }
    }),
    get: requestShim,
    request: requestShim
};

export function makeRequire(addonName: string) {
    return (id: string) => {
        const name = id.replace(/^node:/, "");
        switch (name) {
            case "path": return pathShim;
            case "fs": case "original-fs": return fsShim;
            case "events": return Object.assign(EventEmitterShim, { EventEmitter: EventEmitterShim, default: EventEmitterShim });
            case "electron": return electronShim;
            case "request": return requestShim;
            case "https": case "http": return httpShim;
            case "url": return urlShim;
            case "mime-types": return { lookup: (p: string) => MIME[p.split(".").pop()?.toLowerCase() ?? ""] ?? false };
            case "buffer": return { Buffer: BufferShim };
            case "process": return (window as any).process ?? { platform: "win32", env: {}, versions: {}, cwd: () => "/" };
            case "os": return { platform: () => ((window as any).process?.platform ?? "win32"), EOL: "\n", homedir: () => "", tmpdir: () => "" };
            case "crypto": return {
                randomBytes: (n: number) => BufferShim.from(crypto.getRandomValues(new Uint8Array(n))),
                randomUUID: () => crypto.randomUUID()
            };
            default:
                throw new Error(`[${addonName}] require("${id}") is not supported by DoXck`);
        }
    };
}
