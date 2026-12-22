import { useClipboard } from "@/hooks/use-clipboard";

/** Touch devices get the system share sheet; everything else copies the link. */
const prefersShareSheet = () => typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;

/**
 * Shares a link: the system share sheet on touch devices, otherwise (or if the sheet is dismissed or fails)
 * a copy to the clipboard. `copied` is set briefly after a copy.
 */
export const useShareLink = () => {
    const clipboard = useClipboard();

    const share = async (url: string, title: string) => {
        if (prefersShareSheet()) {
            try {
                await navigator.share({ title, url });
                return;
            } catch {
                // Dismissed or unsupported: fall back to copying.
            }
        }
        await clipboard.copy(url);
    };

    return { share, copied: Boolean(clipboard.copied) };
};
