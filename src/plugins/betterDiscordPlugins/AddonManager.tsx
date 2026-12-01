/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import { Divider } from "@components/Divider";
import { FormSwitch } from "@components/FormSwitch";
import { Paragraph } from "@components/Paragraph";
import { Span } from "@components/Span";
import { Modal, openModal, React, useEffect, useRef, useState } from "@webpack/common";

import { Addon, getAddons, reloadAddons, setAddonEnabled, subscribe } from "./manager";
import { Native } from "./native-bridge";

function useAddons() {
    const [, force] = useState(0);
    useEffect(() => {
        const off = subscribe(() => force(n => n + 1));
        return () => { off(); };
    }, []);
    return getAddons();
}

function SettingsPanel({ addon }: { addon: Addon; }) {
    const host = useRef<HTMLDivElement>(null);

    let panel: any;
    let failure: string | undefined;
    try {
        panel = addon.instance?.getSettingsPanel?.();
    } catch (e: any) {
        failure = String(e?.message ?? e);
    }

    useEffect(() => {
        if (panel instanceof Node && host.current) host.current.replaceChildren(panel);
    }, [panel]);

    if (failure) return <Paragraph>Failed to open settings: {failure}</Paragraph>;
    if (panel == null) return <Paragraph>This plugin has no settings.</Paragraph>;
    if (panel instanceof Node) return <div ref={host} />;
    if (typeof panel === "function") return React.createElement(panel);
    return <>{panel}</>;
}

function openPanel(addon: Addon) {
    openModal(props => (
        <Modal {...props} size="lg" title={`${addon.name} settings`}>
            <SettingsPanel addon={addon} />
        </Modal>
    ));
}

function AddonRow({ addon }: { addon: Addon; }) {
    const hasPanel = addon.enabled && typeof addon.instance?.getSettingsPanel === "function";

    return (
        <div>
            <FormSwitch
                title={`${addon.name} ${addon.version}`}
                description={<>
                    <div>by {addon.author}</div>
                    <div>{addon.description}</div>
                    {addon.error && <div style={{ color: "var(--text-feedback-critical)" }}>Error: {addon.error}</div>}
                </>}
                value={addon.enabled}
                onChange={v => setAddonEnabled(addon, v)}
                hideBorder
            />
            {hasPanel && <Button size="small" variant="secondary" onClick={() => openPanel(addon)}>Settings</Button>}
            <Divider style={{ margin: "12px 0" }} />
        </div>
    );
}

export function AddonManager() {
    const addons = useAddons();
    const [busy, setBusy] = useState(false);
    const plugins = addons.filter(a => a.type === "plugin");
    const themes = addons.filter(a => a.type === "theme");

    return (
        <div>
            <Paragraph>
                Nạp plugin (.plugin.js) và theme (.theme.css) từ thư mục betterdiscord trong thư mục dữ liệu (%APPDATA%\Vencord\betterdiscord). Bỏ file vào đó rồi bấm Reload.
                BdApi mới được cài một phần nên một số plugin có thể không chạy.
            </Paragraph>
            <div style={{ display: "flex", gap: 8, margin: "12px 0" }}>
                <Button size="small" onClick={() => Native.openFolder()}>Mở thư mục</Button>
                <Button
                    size="small"
                    variant="secondary"
                    disabled={busy}
                    onClick={async () => {
                        setBusy(true);
                        try { await reloadAddons(); } finally { setBusy(false); }
                    }}
                >
                    Reload
                </Button>
            </div>

            <Span size="md" weight="semibold">Plugins ({plugins.length})</Span>
            <Divider style={{ margin: "8px 0" }} />
            {plugins.length === 0 && <Paragraph>Chưa có plugin nào.</Paragraph>}
            {plugins.map(a => <AddonRow key={a.filename} addon={a} />)}

            <Span size="md" weight="semibold">Themes ({themes.length})</Span>
            <Divider style={{ margin: "8px 0" }} />
            {themes.length === 0 && <Paragraph>Chưa có theme nào.</Paragraph>}
            {themes.map(a => <AddonRow key={a.filename} addon={a} />)}
        </div>
    );
}
