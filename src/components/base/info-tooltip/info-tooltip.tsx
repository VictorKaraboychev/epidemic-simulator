import type { FC, ReactNode, RefObject, SVGProps } from "react";
import { useState } from "react";
import { InfoCircle } from "@untitledui/icons";
import { Tooltip, TooltipTrigger } from "@/components/base/tooltip/tooltip";
import { cx } from "@/utils/cx";

interface InfoTooltipProps {
    /** Accessible name of the trigger, e.g. "About superspreaders". */
    label: string;
    title: ReactNode;
    description: ReactNode;
    placement?: "top" | "bottom" | "left" | "right";
    /** What the tooltip sits beside, if not the icon: e.g. a whole figure, so its explanation never covers it. */
    anchorRef?: RefObject<Element | null>;
    /** The trigger's icon: (i) by default. */
    icon?: FC<SVGProps<SVGSVGElement>>;
    /** Custom trigger content instead of the icon (e.g. a legend key that explains its control). */
    trigger?: ReactNode;
    className?: string;
}

/**
 * An (i) icon that explains the control beside it. Opens on hover and keyboard focus like any tooltip,
 * and on tap for touch screens. Tooltips can't hold links, so cite sources by their reference number.
 */
export const InfoTooltip = ({ label, title, description, placement = "top", anchorRef, icon: Icon = InfoCircle, trigger, className }: InfoTooltipProps) => {
    const [open, setOpen] = useState(false);

    return (
        <Tooltip
            title={title}
            description={description}
            placement={placement}
            {...(anchorRef ? { triggerRef: anchorRef } : {})}
            isOpen={open}
            onOpenChange={setOpen}
        >
            <TooltipTrigger
                aria-label={label}
                onPress={() => setOpen((current) => !current)}
                className={cx(
                    "rounded-full p-0.5 text-fg-quaternary outline-focus-ring transition duration-100 ease-linear hover:text-fg-quaternary_hover focus-visible:outline-2",
                    className,
                )}
            >
                {trigger ?? <Icon aria-hidden="true" className="size-4" />}
            </TooltipTrigger>
        </Tooltip>
    );
};
