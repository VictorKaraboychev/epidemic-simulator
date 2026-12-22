import type { ReactNode, Ref } from "react";
import { ChevronRight } from "@untitledui/icons";
import { cx } from "@/utils/cx";

/**
 * A native `<details>` disclosure with the site's meta label (mono, uppercase) and a chevron that turns when open.
 * Collapsed by default; pass a ref to open it from elsewhere (e.g. a citation marker jumping into a reference list).
 */
export const Disclosure = ({
    ref,
    label,
    children,
    className,
}: {
    ref?: Ref<HTMLDetailsElement>;
    label: ReactNode;
    children: ReactNode;
    className?: string;
}) => (
    <details ref={ref} className={cx("group/disclosure", className)}>
        <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-xs font-mono text-xs tracking-[0.08em] text-quaternary uppercase outline-focus-ring hover:text-tertiary focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden="true" className="size-3.5 transition-transform group-open/disclosure:rotate-90" />
            {label}
        </summary>
        {children}
    </details>
);
