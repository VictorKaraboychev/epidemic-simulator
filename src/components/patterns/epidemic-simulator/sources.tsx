import { type Ref, createContext, useContext } from "react";
import { AlertCircle } from "@untitledui/icons";
import { CITATIONS, type CitationId, type Cited, citationsFor } from "epidemic-engine/advanced";
import { useTranslations } from "use-intl";
import { Disclosure } from "@/components/base/disclosure/disclosure";
import { InfoTooltip } from "@/components/base/info-tooltip/info-tooltip";
import { CITATION_ORDER, citationNumber } from "@/lib/epidemic/catalog";
import { withPeriod } from "@/utils/format/citation";

/** The anchor id of a source in the reference list. */
const sourceAnchor = (source: CitationId) => `preset-source-${source}`;

/**
 * Inside a tooltip, which can't hold links or tooltips of its own, citations are plain reference numbers and caveats
 * are spelled out.
 */
export const PlainCitations = createContext(false);

/** Numbered citation markers that open the reference list and jump to the entry. */
export const SourceMarkers = ({ sources, onOpen }: { sources: CitationId[]; onOpen?: () => void }) => {
    const t = useTranslations("simulator.presets.sources");
    const plain = useContext(PlainCitations);
    // One marker per source, even when a source backs two numbers.
    const unique = [...new Set(sources)];
    if (plain) return <span className="ml-1 font-mono">{unique.map((source) => `[${citationNumber(source)}]`).join("")}</span>;
    return unique.map((source) => (
        <a
            key={source}
            href={`#${sourceAnchor(source)}`}
            onClick={onOpen}
            className="ml-1 rounded-xs font-mono text-xs text-brand-secondary outline-focus-ring hover:underline focus-visible:outline-2"
        >
            <span aria-hidden="true">[{citationNumber(source)}]</span>
            <span className="sr-only">{t("cite", { number: citationNumber(source) })}</span>
        </a>
    ));
};

/** A (!) beside values the sources ask to read with care, explaining why in a tooltip. Nothing when none do. */
export const CaveatMarker = ({ values }: { values: Cited[] }) => {
    const t = useTranslations("simulator.presets.caveats");
    const plain = useContext(PlainCitations);
    const caveats = [...new Set(values.flatMap((value) => (value.caveat ? [value.caveat] : [])))];
    if (!caveats.length) return null;
    if (plain) return <span className="mt-1 block italic">{caveats.map((caveat) => t(`items.${caveat}`)).join(" ")}</span>;
    return (
        <InfoTooltip
            label={t("label")}
            title={t("title")}
            description={caveats.map((caveat) => t(`items.${caveat}`)).join(" ")}
            icon={AlertCircle}
            className="-my-1 ml-0.5 inline-flex align-middle"
        />
    );
};

/** What a line of values rests on: its sources' markers, then a caveat marker if any value has one. */
export const ValueSources = ({ values, onOpen }: { values: Cited[]; onOpen?: () => void }) => (
    <>
        <SourceMarkers sources={values.flatMap(citationsFor)} onOpen={onOpen} />
        <CaveatMarker values={values} />
    </>
);

/** The reference list for the preset numbers, in a disclosure. Citation markers open it before jumping. */
export const SourceList = ({ ref }: { ref: Ref<HTMLDetailsElement> }) => {
    const t = useTranslations("simulator.presets.sources");
    return (
        <Disclosure ref={ref} label={t("label")} className="border-t border-secondary pt-4">
            <ol className="mt-3 flex flex-col gap-2 text-xs text-tertiary">
                {CITATION_ORDER.map((id) => {
                    const source = CITATIONS[id];
                    return (
                        <li
                            key={id}
                            id={sourceAnchor(id)}
                            className="flex gap-2 rounded-xs target:bg-tertiary target:shadow-[0_0_0_6px_var(--color-bg-tertiary)]"
                        >
                            <span className="w-6 shrink-0 font-mono text-quaternary">[{citationNumber(id)}]</span>
                            <span>
                                {withPeriod(source.authors)}{" "}
                                <a
                                    href={source.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="rounded-xs text-secondary underline decoration-neutral-300 underline-offset-2 outline-focus-ring hover:text-primary hover:decoration-current focus-visible:outline-2 dark:decoration-neutral-700"
                                >
                                    {source.title}
                                    <span className="sr-only"> {t("opensInNewTab")}</span>
                                </a>
                                . <span className="italic">{source.venue}</span>. {source.details}.
                            </span>
                        </li>
                    );
                })}
            </ol>
        </Disclosure>
    );
};
