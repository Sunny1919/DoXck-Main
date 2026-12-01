/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// BdApi.UI: notifications, toasts, tooltips, modals and the settings panel builder

import { Button } from "@components/Button";
import { FormSwitch } from "@components/FormSwitch";
import { Alerts, Modal, openModal, React, useState } from "@webpack/common";

const STYLE_ID = "doxck-bd-ui-style";

const TYPE_COLORS: Record<string, string> = {
    info: "#4f8cff",
    success: "#3ba55d",
    warn: "#faa61a",
    warning: "#faa61a",
    error: "#ed4245",
    danger: "#ed4245",
    "": "#6d6f78"
};

function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
#doxck-bd-notifications { position: fixed; top: 44px; right: 16px; z-index: 100000; display: flex; flex-direction: column; gap: 8px; width: 340px; pointer-events: none; }
.doxck-bd-notification { pointer-events: auto; cursor: pointer; padding: 12px 14px; border-radius: 12px; color: var(--text-default, #fff); background: var(--background-surface-highest, #2b2d31); border-left: 4px solid var(--doxck-bd-color); box-shadow: 0 8px 28px rgba(0,0,0,.4); animation: doxck-bd-in .2s ease-out; }
.doxck-bd-notification-title { font-weight: 600; margin-bottom: 2px; }
.doxck-bd-notification-actions { display: flex; gap: 6px; margin-top: 8px; }
.doxck-bd-notification-actions button { cursor: pointer; border: 0; border-radius: 6px; padding: 4px 10px; color: #fff; background: var(--doxck-bd-color); }
#doxck-bd-toasts { position: fixed; left: 50%; bottom: 90px; transform: translateX(-50%); z-index: 100000; display: flex; flex-direction: column; align-items: center; gap: 8px; pointer-events: none; }
.doxck-bd-toast { pointer-events: auto; cursor: pointer; padding: 10px 16px; border-radius: 999px; color: #fff; background: var(--doxck-bd-color); box-shadow: 0 6px 22px rgba(0,0,0,.4); animation: doxck-bd-in .2s ease-out; }
.doxck-bd-tooltip { position: fixed; z-index: 100001; padding: 6px 10px; border-radius: 8px; font-size: 14px; max-width: 320px; color: var(--text-default, #fff); background: var(--background-surface-highest, #111214); box-shadow: 0 6px 20px rgba(0,0,0,.45); pointer-events: none; }
.doxck-bd-setting { margin: 14px 0; }
.doxck-bd-setting-name { font-weight: 600; margin-bottom: 4px; }
.doxck-bd-setting-note { color: var(--text-muted); font-size: 13px; margin-bottom: 6px; }
.doxck-bd-input { width: 100%; box-sizing: border-box; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--border-normal, #555); color: var(--text-default); background: var(--input-background-default, transparent); }
.doxck-bd-category { margin: 12px 0; border: 1px solid var(--border-subtle, #444); border-radius: 12px; }
.doxck-bd-category-header { cursor: pointer; padding: 12px 14px; font-weight: 600; display: flex; justify-content: space-between; }
.doxck-bd-category-body { padding: 0 14px 6px; }
@keyframes doxck-bd-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }`;
    document.head.append(style);
}

function stack(id: string) {
    ensureStyle();
    let el = document.getElementById(id);
    if (!el) {
        el = document.createElement("div");
        el.id = id;
        document.body.append(el);
    }
    return el;
}

// ------------------------------------------------------------ notifications and toasts

interface NotificationOptions {
    title?: string;
    content?: any;
    type?: string;
    duration?: number;
    onClick?: (e: MouseEvent) => void;
    actions?: { label: string; onClick?: () => void; }[];
}

function showNotification(options: NotificationOptions) {
    const { title = "", content = "", type = "info", duration = 5000, onClick, actions = [] } = options;

    const el = document.createElement("div");
    el.className = "doxck-bd-notification";
    el.style.setProperty("--doxck-bd-color", TYPE_COLORS[type] ?? TYPE_COLORS.info);

    if (title) {
        const t = document.createElement("div");
        t.className = "doxck-bd-notification-title";
        t.textContent = String(title);
        el.append(t);
    }

    const body = document.createElement("div");
    if (content instanceof Node) body.append(content);
    else body.textContent = String(content);
    el.append(body);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const close = () => {
        clearTimeout(timer);
        el.remove();
    };

    if (actions.length) {
        const row = document.createElement("div");
        row.className = "doxck-bd-notification-actions";
        for (const a of actions) {
            const b = document.createElement("button");
            b.textContent = a.label;
            b.onclick = e => { e.stopPropagation(); a.onClick?.(); close(); };
            row.append(b);
        }
        el.append(row);
    }

    el.addEventListener("click", e => { onClick?.(e); close(); });
    el.addEventListener("contextmenu", e => { e.preventDefault(); close(); });
    el.addEventListener("auxclick", close);

    stack("doxck-bd-notifications").append(el);
    if (Number.isFinite(duration) && duration > 0) timer = setTimeout(close, duration);

    return { isVisible: () => el.isConnected, close };
}

interface ToastOptions {
    type?: string;
    timeout?: number;
    onClick?: (e: MouseEvent) => void;
    onContext?: (e: MouseEvent) => void;
}

export function uiToast(content: string, { type = "", timeout = 3000, onClick, onContext }: ToastOptions = {}) {
    const el = document.createElement("div");
    el.className = "doxck-bd-toast";
    el.style.setProperty("--doxck-bd-color", TYPE_COLORS[type] ?? TYPE_COLORS[""]);
    el.textContent = String(content);

    const close = () => el.remove();
    el.addEventListener("click", e => { onClick?.(e); close(); });
    el.addEventListener("contextmenu", e => { e.preventDefault(); onContext?.(e); close(); });
    el.addEventListener("auxclick", close);

    stack("doxck-bd-toasts").append(el);
    setTimeout(close, timeout);
}

// ------------------------------------------------------------ tooltips

function createTooltip(node: HTMLElement, content: string | HTMLElement, { side = "top", style }: { side?: string; style?: string; disabled?: boolean; } = {}) {
    ensureStyle();
    let tip: HTMLElement | undefined;
    const tooltip = { label: content, disabled: false, side, show: () => { }, hide: () => { } };

    tooltip.show = () => {
        if (tooltip.disabled || tip) return;
        tip = document.createElement("div");
        tip.className = "doxck-bd-tooltip";
        if (style) tip.style.cssText += style;
        const { label } = tooltip;
        if (label instanceof Node) tip.append(label.cloneNode(true));
        else tip.textContent = String(label);
        document.body.append(tip);

        const r = node.getBoundingClientRect();
        const t = tip.getBoundingClientRect();
        const gap = 8;
        let x = r.left + r.width / 2 - t.width / 2;
        let y = r.top - t.height - gap;
        if (tooltip.side === "bottom") y = r.bottom + gap;
        else if (tooltip.side === "left") { x = r.left - t.width - gap; y = r.top + r.height / 2 - t.height / 2; }
        else if (tooltip.side === "right") { x = r.right + gap; y = r.top + r.height / 2 - t.height / 2; }
        tip.style.left = `${Math.max(4, Math.min(x, innerWidth - t.width - 4))}px`;
        tip.style.top = `${Math.max(4, Math.min(y, innerHeight - t.height - 4))}px`;
    };

    tooltip.hide = () => {
        tip?.remove();
        tip = undefined;
    };

    node.addEventListener("mouseenter", tooltip.show);
    node.addEventListener("mouseleave", tooltip.hide);
    node.addEventListener("click", tooltip.hide);
    return tooltip;
}

// ------------------------------------------------------------ modals

interface ConfirmOptions {
    confirmText?: string;
    cancelText?: string | null;
    danger?: boolean;
    onConfirm?: () => void;
    onCancel?: () => void;
}

const asNode = (content: any) => Array.isArray(content) ? <>{content}</> : content;

function showConfirmationModal(title: any, body: any, options: ConfirmOptions = {}) {
    openModal((props: any) => {
        const actions: { text: string; variant: string; onClick(): void; }[] = [];
        if (options.cancelText !== null) {
            actions.push({
                text: options.cancelText ?? "Cancel",
                variant: "secondary",
                onClick() {
                    options.onCancel?.();
                    props.onClose();
                }
            });
        }
        actions.push({
            text: options.confirmText ?? "Okay",
            variant: options.danger ? "critical-primary" : "primary",
            onClick() {
                options.onConfirm?.();
                props.onClose();
            }
        });

        return (
            <Modal {...props} size="md" title={title} actions={actions}>
                {asNode(body)}
            </Modal>
        );
    });
    return title;
}

interface ChangelogOptions {
    title: string;
    subtitle?: string;
    footer?: any;
    changes?: { title: string; type?: string; items: string[]; blurb?: string; }[];
}

function showChangelogModal({ title, subtitle, footer, changes = [] }: ChangelogOptions) {
    openModal((props: any) => (
        <Modal {...props} size="md" title={title} subtitle={subtitle}>
            {changes.map(section => (
                <div key={section.title} style={{ margin: "12px 0" }}>
                    <div style={{ fontWeight: 700, color: TYPE_COLORS[section.type === "fixed" ? "success" : section.type === "added" ? "info" : "warn"] }}>{section.title}</div>
                    {section.blurb && <div style={{ color: "var(--text-muted)" }}>{section.blurb}</div>}
                    <ul>{section.items.map((item, i) => <li key={i}>{item}</li>)}</ul>
                </div>
            ))}
            {footer && <div style={{ marginTop: 16 }}>{footer}</div>}
        </Modal>
    ));
}

// ------------------------------------------------------------ settings panel

interface SettingDef {
    id: string;
    type: string;
    name?: string;
    note?: string;
    value?: any;
    options?: { name?: string; label?: string; value: any; }[];
    min?: number;
    max?: number;
    step?: number;
    settings?: SettingDef[];
    collapsible?: boolean;
    shown?: boolean;
    disabled?: boolean;
    children?: any;
    onChange?: (value: any) => void;
    onClick?: () => void;
}

function SettingRow({ def, onChange }: { def: SettingDef; onChange: (value: any) => void; }) {
    const [value, setValue] = useState(def.value);
    const update = (v: any) => {
        setValue(v);
        def.onChange?.(v);
        onChange(v);
    };

    if (def.type === "switch") {
        return <FormSwitch title={def.name} description={def.note} value={!!value} onChange={update} disabled={def.disabled} hideBorder />;
    }

    if (def.type === "custom") return <div className="doxck-bd-setting">{def.children}</div>;

    let control: any = null;
    switch (def.type) {
        case "radio":
            control = (def.options ?? []).map((o, i) => (
                <label key={i} style={{ display: "block", cursor: "pointer", margin: "4px 0" }}>
                    <input type="radio" checked={value === o.value} disabled={def.disabled} onChange={() => update(o.value)} /> {o.name ?? o.label}
                </label>
            ));
            break;
        case "dropdown":
            control = (
                <select className="doxck-bd-input" value={String(value)} disabled={def.disabled} onChange={e => update((def.options ?? []).find(o => String(o.value) === e.target.value)?.value ?? e.target.value)}>
                    {(def.options ?? []).map((o, i) => <option key={i} value={String(o.value)}>{o.label ?? o.name}</option>)}
                </select>
            );
            break;
        case "slider":
            control = <input type="range" min={def.min} max={def.max} step={def.step} value={value} disabled={def.disabled} onChange={e => update(Number(e.target.value))} style={{ width: "100%" }} />;
            break;
        case "color":
            control = <input type="color" value={value} disabled={def.disabled} onChange={e => update(e.target.value)} />;
            break;
        case "button":
            control = <Button size="small" onClick={() => def.onClick?.()} disabled={def.disabled}>{def.name}</Button>;
            break;
        case "number":
            control = <input className="doxck-bd-input" type="number" value={value} min={def.min} max={def.max} step={def.step} disabled={def.disabled} onChange={e => update(Number(e.target.value))} />;
            break;
        default: // text, textarea, file, ...
            control = <input className="doxck-bd-input" type="text" value={value ?? ""} disabled={def.disabled} onChange={e => update(e.target.value)} />;
    }

    return (
        <div className="doxck-bd-setting">
            {def.type !== "button" && def.name && <div className="doxck-bd-setting-name">{def.name}</div>}
            {def.note && <div className="doxck-bd-setting-note">{def.note}</div>}
            {control}
        </div>
    );
}

interface PanelProps {
    settings: SettingDef[];
    onChange?: (category: string | null, id: string, value: any) => void;
    getDrawerState?: (id: string, defaultShown: boolean) => boolean;
    onDrawerToggle?: (id: string, shown: boolean) => void;
}

function Category({ def, props }: { def: SettingDef; props: PanelProps; }) {
    const defaultShown = def.shown ?? true;
    const [shown, setShown] = useState(props.getDrawerState?.(def.id, defaultShown) ?? defaultShown);

    return (
        <div className="doxck-bd-category">
            <div
                className="doxck-bd-category-header"
                onClick={() => {
                    if (def.collapsible === false) return;
                    setShown(!shown);
                    props.onDrawerToggle?.(def.id, !shown);
                }}
            >
                <span>{def.name}</span>
                {def.collapsible !== false && <span>{shown ? "▾" : "▸"}</span>}
            </div>
            {shown && (
                <div className="doxck-bd-category-body">
                    {(def.settings ?? []).map(s => <SettingRow key={s.id} def={s} onChange={v => props.onChange?.(def.id, s.id, v)} />)}
                </div>
            )}
        </div>
    );
}

function SettingsPanel(props: PanelProps) {
    ensureStyle();
    return (
        <div>
            {props.settings.map(def => {
                if (!def.id || !def.type) throw new Error("Setting item missing id or type");
                return def.type === "category"
                    ? <Category key={def.id} def={def} props={props} />
                    : <SettingRow key={def.id} def={def} onChange={v => props.onChange?.(null, def.id, v)} />;
            })}
        </div>
    );
}

// ------------------------------------------------------------ notice

function showNotice(content: any, options: { type?: string; buttons?: { label: string; onClick(): void; }[]; timeout?: number; } = {}) {
    ensureStyle();
    const bar = document.createElement("div");
    Object.assign(bar.style, {
        position: "fixed", top: "34px", left: "50%", transform: "translateX(-50%)", zIndex: "99999",
        padding: "10px 16px", borderRadius: "12px", color: "#fff", display: "flex", gap: "10px", alignItems: "center",
        background: TYPE_COLORS[options.type ?? "info"] ?? TYPE_COLORS.info, boxShadow: "0 8px 30px rgba(0,0,0,.35)"
    });
    bar.append(content instanceof Node ? content : document.createTextNode(String(content)));

    for (const b of options.buttons ?? []) {
        const btn = document.createElement("button");
        btn.textContent = b.label;
        btn.onclick = () => { b.onClick(); bar.remove(); };
        bar.append(btn);
    }
    const x = document.createElement("button");
    x.textContent = "✕";
    x.onclick = () => bar.remove();
    bar.append(x);

    document.body.append(bar);
    if (options.timeout) setTimeout(() => bar.remove(), options.timeout);
    return () => bar.remove();
}

function buildSettingsPanel(props: PanelProps) {
    if (!props.settings?.length) throw new Error("No settings provided!");
    return React.createElement(SettingsPanel, props);
}

export const UiApi = {
    alert(title: any, body: any) {
        Alerts.show({ title, body: asNode(body), confirmText: "Okay" });
    },
    showConfirmationModal,
    showChangelogModal,
    showInviteModal(code: string) {
        window.open(`https://discord.gg/${String(code).replace(/^.*\//, "")}`, "_blank");
    },
    showNotification,
    showToast: uiToast,
    showNotice,
    createTooltip,
    buildSettingsPanel,
    buildSettingItem: (def: SettingDef) => React.createElement(SettingRow, { def, onChange: () => { } }),
    async openDialog() {
        throw new Error("BdApi.UI.openDialog is not supported by DoXck");
    }
};
