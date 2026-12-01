/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated, DoXck and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Port of BetterDiscord's BdApi.ReactUtils (src/betterdiscord/utils/react.ts)

import { React } from "@webpack/common";

type AnyFn = (...args: any[]) => any;

export function getInternalInstance(node: any) {
    if (!node) return null;
    if (node.__reactFiber$) return node.__reactFiber$;
    const key = Object.keys(node).find(k => k.startsWith("__reactInternalInstance") || k.startsWith("__reactFiber"));
    return key ? node[key] : null;
}

export function getOwnerInstance(node: any, {
    include,
    exclude = ["Popout", "Tooltip", "Scroller", "BackgroundFlash"],
    filter = () => true
}: { include?: string[]; exclude?: string[]; filter?: AnyFn; } = {}) {
    if (!node) return null;

    const excluding = include === undefined;
    const nameFilter = excluding ? exclude : include;

    const getDisplayName = (owner: any) => owner.type?.displayName || owner.type?.name || null;
    const classFilter = (owner: any) => {
        const name = getDisplayName(owner);
        return name !== null && (nameFilter?.includes(name) !== excluding);
    };

    let curr = getInternalInstance(node);
    while (curr?.return) {
        curr = curr.return;
        const owner = curr.stateNode;
        if (owner && !(owner instanceof HTMLElement) && classFilter(curr) && filter(owner)) return owner;
    }

    return null;
}

export function wrapElement(element: Element | Element[]) {
    return class ReactWrapper extends React.Component<any, { hasError: boolean; }> {
        element = element;
        state = { hasError: false };
        ref = React.createRef<HTMLDivElement>();

        componentDidCatch() {
            this.setState({ hasError: true });
        }

        componentDidMount() {
            const host = this.ref.current;
            if (!host) return;

            if (Array.isArray(this.element)) this.element.forEach(el => host.appendChild(el));
            else host.appendChild(this.element);
        }

        render() {
            return this.state.hasError ? null : React.createElement("div", { className: "react-wrapper", ref: this.ref });
        }
    };
}

const exoticComponents = {
    memo: Symbol.for("react.memo"),
    forwardRef: Symbol.for("react.forward_ref"),
    lazy: Symbol.for("react.lazy")
};

export function getType(elementType: any): any {
    while (true) {
        switch (elementType?.$$typeof) {
            case exoticComponents.memo:
                elementType = elementType.type;
                break;
            case exoticComponents.forwardRef:
                elementType = elementType.render;
                break;
            case exoticComponents.lazy: {
                const payload = elementType._payload;
                elementType = payload._status === 1 ? payload._result.default : () => { };
                break;
            }
            default:
                return elementType;
        }
    }
}

const USE_ERR_MSG = "Minified React error #460; visit https://react.dev/errors/460 for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
const NO_RESOLVE = Symbol("no-resolve");
const noop = () => { };

const patchedReactHooks: Record<string, AnyFn> = {
    use(usable: any) {
        if (typeof usable.then === "function") {
            let value: any = NO_RESOLVE;
            usable.then((ret: any) => { value = ret; });
            if (value === NO_RESOLVE) throw new Error(USE_ERR_MSG);
            return value;
        }
        return usable._currentValue;
    },
    useFormState: (_action: AnyFn, initialState: any) => [initialState, noop, false],
    useActionState: (_action: AnyFn, initialState: any) => [initialState, noop, false],
    readContext: (context: any) => context._currentValue,
    useOptimistic: (passthrough: any) => [passthrough, noop],
    useMemo: (factory: AnyFn) => factory(),
    useState(initial: any) {
        return [typeof initial === "function" ? initial() : initial, noop];
    },
    useReducer: (_reducer: AnyFn, initial: any) => [initial, noop],
    useRef: (value: any = null) => ({ current: value }),
    useCallback: (callback: AnyFn) => callback,
    useContext: (context: any) => context._currentValue,
    useEffect: noop,
    useLayoutEffect: noop,
    useImperativeHandle: noop,
    useTransition: () => [false, (callback: AnyFn) => callback()],
    useInsertionEffect: noop,
    useDebugValue: noop,
    useDeferredValue: (value: any) => value,
    useSyncExternalStore: (_subscribe: AnyFn, getSnapshot: AnyFn) => getSnapshot(),
    useId: () => Math.random().toString(36).substr(2, 9)
};

export function wrapInHooks(functionComponent: any, customPatches: Record<string, AnyFn> = {}) {
    const FC = getType(functionComponent);

    return function wrappedComponent(props: any) {
        const dispatcher = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE.H;
        const original = { ...dispatcher };

        Object.assign(dispatcher, patchedReactHooks, customPatches);

        try {
            return FC(props);
        } catch (error) {
            if (error instanceof Error && error.message === USE_ERR_MSG) return;
            throw error;
        } finally {
            Object.assign(dispatcher, original);
        }
    };
}

export const ReactUtilsApi = {
    get rootInstance() {
        return (document.getElementById("app-mount") as any)?._reactRootContainer?._internalRoot?.current;
    },
    getInternalInstance,
    getOwnerInstance,
    wrapElement,
    wrapInHooks,
    getType,
    // BetterDiscord forces a re-render through react-reconciler internals, which DoXck does not expose
    rerenderComponent: noop,
    createNodePatcher() {
        throw new Error("BdApi.ReactUtils.createNodePatcher is not supported by DoXck");
    }
};
