import type { ReduceMotion } from "./preferences/types.ts";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export type MotionPolicy = {
    readonly gameAnimations: boolean;
    readonly interfaceMotion: boolean;
};

export function getMotionPolicy(preference: ReduceMotion, systemReduced: boolean): MotionPolicy {
    const mode = systemReduced ? "all" : preference;
    return { gameAnimations: mode === "off", interfaceMotion: mode !== "all" };
}

function getMotionQuery(): MediaQueryList | undefined {
    return typeof window === "undefined" ? undefined : window.matchMedia?.(REDUCED_MOTION_QUERY);
}

export function readSystemMotion(): boolean {
    return getMotionQuery()?.matches ?? false;
}

export function subscribeToSystemMotion(change: () => void): () => void {
    const query = getMotionQuery();
    query?.addEventListener("change", change);
    return () => query?.removeEventListener("change", change);
}
