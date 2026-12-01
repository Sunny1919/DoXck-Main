/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { PluginNative } from "@utils/types";

export const Native = VencordNative.pluginHelpers.BetterDiscordPlugins as PluginNative<typeof import("./native")>;
