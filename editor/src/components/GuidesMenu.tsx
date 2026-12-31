import React, { useEffect, useRef } from "react";

/** The static guides built by scripts/build-seo-pages.mjs, by slug and heading. */
const GUIDES: { slug: string; label: string }[] = [
    { slug: "animated-gradient-generator", label: "Animated gradient generator" },
    { slug: "animated-3d-background-for-websites", label: "Animated 3D backgrounds for websites" },
    { slug: "css-animated-gradient-background", label: "Animated CSS gradient background" },
    { slug: "mesh-gradient-generator", label: "Mesh gradient generator" },
    { slug: "gradient-video-background", label: "Gradient video generator" },
    { slug: "gradient-generator", label: "Gradient generator" }
];

/**
 * Footer menu into the static guides. The homepage holds nearly every backlink
 * and linked to none of them.
 *
 * A native <details> rather than a popover: the links are in the DOM while it is
 * closed, so a crawler that never clicks still finds them.
 */
export function GuidesMenu({
                               onDark,
                               onNavigate
                           }: {
    onDark: boolean;
    onNavigate?: (slug: string) => void;
}) {
    const ref = useRef<HTMLDetailsElement>(null);

    useEffect(() => {
        const close = () => {
            if (ref.current) ref.current.open = false;
        };
        const onPointerDown = (e: PointerEvent) => {
            if (!ref.current?.contains(e.target as Node)) close();
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== "Escape" || !ref.current?.open) return;
            close();
            ref.current.querySelector("summary")?.focus();
        };
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, []);

    return (
        <details ref={ref} className="relative text-[11px] sm:text-xs whitespace-nowrap">
            <summary
                className="cursor-pointer list-none font-bold opacity-50 hover:opacity-80 hover:underline transition-opacity [&::-webkit-details-marker]:hidden"
                style={{ color: onDark ? "white" : "black" }}
            >
                Guides
            </summary>
            <nav
                aria-label="Guides"
                className="fixed bottom-14 left-4 flex flex-col xl:absolute xl:bottom-full xl:left-0 xl:mb-2 rounded-lg p-1.5 shadow-lg backdrop-blur-md"
                style={{
                    backgroundColor: onDark ? "rgba(17,17,19,0.75)" : "rgba(255,255,255,0.85)",
                    border: `1px solid ${onDark ? "rgba(255,255,255,0.16)" : "rgba(17,17,19,0.08)"}`
                }}
            >
                {GUIDES.map(({ slug, label }) => (
                    <a
                        key={slug}
                        href={`/${slug}/`}
                        className="rounded px-2 py-1.5 hover:underline"
                        style={{ color: onDark ? "white" : "black" }}
                        onClick={() => onNavigate?.(slug)}
                    >
                        {label}
                    </a>
                ))}
            </nav>
        </details>
    );
}
