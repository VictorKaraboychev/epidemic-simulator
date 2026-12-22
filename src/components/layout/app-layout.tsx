import { Outlet } from "react-router";
import { useTranslations } from "use-intl";
import { ButtonUtility } from "@/components/base/buttons/button-utility";
import { ThemeToggle } from "@/components/layout/theme-toggle";

/** Where the code lives. */
export const REPOSITORY_URL = "https://github.com/VictorKaraboychev/epidemic-simulator";
/** The authors' GitHub profiles, linked from their names in the header. */
const AUTHORS = {
    victor: "https://github.com/VictorKaraboychev",
    ziyuan: "https://github.com/Ziyuan-Zhang429",
} as const;

/** A name in the credit line, linking to its author's GitHub profile. */
const authorLink = (href: string) => (chunks: React.ReactNode) => (
    <a
        href={href}
        className="decoration-tertiary rounded-xs text-secondary underline underline-offset-2 outline-focus-ring transition duration-100 ease-linear hover:text-primary hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2"
    >
        {chunks}
    </a>
);

const GitHubMark = (props: React.SVGProps<SVGSVGElement>) => (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" {...props}>
        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
);

/**
 * The app's frame: a slim bar (who made it, the code, the theme) over the simulator, which from `lg` fills exactly the
 * rest of the viewport (the window never scrolls; the simulator scrolls its own panels).
 */
export const AppLayout = () => {
    const t = useTranslations("layout");
    return (
        <div className="flex min-h-dvh flex-col bg-page lg:h-dvh">
            <a
                href="#main"
                className="sr-only z-50 rounded-lg bg-brand-solid px-4 py-2 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
            >
                {t("skipToContent")}
            </a>
            <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-secondary px-4 md:px-6">
                <p className="truncate font-mono text-xs text-tertiary">
                    {t.rich("credit", { victor: authorLink(AUTHORS.victor), ziyuan: authorLink(AUTHORS.ziyuan) })}
                </p>
                <div className="flex items-center gap-1">
                    <ButtonUtility color="tertiary" size="sm" href={REPOSITORY_URL} target="_blank" rel="noopener" tooltip={t("source")} icon={GitHubMark} />
                    <ThemeToggle />
                </div>
            </header>
            <main id="main" tabIndex={-1} className="relative flex-1 outline-none lg:min-h-0 lg:overflow-hidden">
                <Outlet />
            </main>
        </div>
    );
};
