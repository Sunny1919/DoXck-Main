/*
 * Vencord, a modification for Discord's desktop app
 * Copyright (c) 2023 Vendicated and contributors
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

export const enum IpcEvents {
    INIT_FILE_WATCHERS = "DoXckInitFileWatchers",

    OPEN_QUICKCSS = "DoXckOpenQuickCss",
    GET_QUICK_CSS = "DoXckGetQuickCss",
    SET_QUICK_CSS = "DoXckSetQuickCss",
    QUICK_CSS_UPDATE = "DoXckQuickCssUpdate",

    GET_SETTINGS = "DoXckGetSettings",
    SET_SETTINGS = "DoXckSetSettings",

    GET_THEMES_LIST = "DoXckGetThemesList",
    GET_THEME_DATA = "DoXckGetThemeData",
    GET_THEME_SYSTEM_VALUES = "DoXckGetThemeSystemValues",
    THEME_UPDATE = "DoXckThemeUpdate",

    OPEN_EXTERNAL = "DoXckOpenExternal",
    OPEN_THEMES_FOLDER = "DoXckOpenThemesFolder",
    OPEN_SETTINGS_FOLDER = "DoXckOpenSettingsFolder",

    UPDATER_LIST_UPDATES = "DoXckGetUpdates",
    UPDATER_GET_REPO = "DoXckGetRepo",
    UPDATER_FETCH_UPDATE = "DoXckUpdate",
    UPDATER_APPLY_UPDATE = "DoXckBuild",

    OPEN_MONACO_EDITOR = "DoXckOpenMonacoEditor",
    GET_MONACO_THEME = "DoXckGetMonacoTheme",

    GET_PLUGIN_IPC_METHOD_MAP = "DoXckGetPluginIpcMethodMap",

    CSP_IS_DOMAIN_ALLOWED = "DoXckCspIsDomainAllowed",
    CSP_REMOVE_OVERRIDE = "DoXckCspRemoveOverride",
    CSP_REQUEST_ADD_OVERRIDE = "DoXckCspRequestAddOverride",

    GET_RENDERER_CSS = "DoXckGetRendererCss",
    RENDERER_CSS_UPDATE = "DoXckRendererCssUpdate",
    PRELOAD_GET_RENDERER_JS = "DoXckPreloadGetRendererJs",

    SUPPORTS_WINDOWS_MATERIAL = "DoXckSupportsWindowsMaterial",
}
