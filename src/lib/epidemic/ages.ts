/**
 * Realistic ages: with "Everyone" chosen, each person has an age (the engine's US 2024 population) and dies at the
 * rate published for it, where the pathogen has rates by age. The other population groups put everyone at one rate.
 */
import { type CitationId, Group, type PathogenProfile, Population, baseGroupOf, fatalityAtAge, fatalityGroups } from "epidemic-engine/advanced";

const PROFILE = Population.US_2024;
const AGES = PROFILE.ages!;
const PEOPLE = AGES.counts.reduce((sum, count) => sum + count, 0);

/** The source of the ages. */
export const AGES_CITATION: CitationId = AGES.citation!;

/**
 * Whether people die at their own age's rate: with everyone chosen, for a pathogen with rates by age whose overall
 * data covers everyone (RSV's is for children under 5, so the rest of the ages would be a guess).
 */
export const usesAges = (pathogen: PathogenProfile | null, population: Group): pathogen is PathogenProfile =>
    pathogen !== null && population === Group.All && baseGroupOf(pathogen).id === Group.All && fatalityGroups(pathogen).some((group) => group.ages);

/** The average fatality over the population's ages, if everyone is equally likely to be infected. */
export const averageFatality = (pathogen: PathogenProfile) => AGES.counts.reduce((sum, count, age) => sum + count * fatalityAtAge(pathogen, age), 0) / PEOPLE;

/** Each person's fatality relative to the average, from their age. */
export const fatalityScale = (pathogen: PathogenProfile, ages: Uint8Array) => {
    const average = averageFatality(pathogen);
    const byAge = Float32Array.from({ length: 256 }, (_, age) => fatalityAtAge(pathogen, age) / average);
    return Float32Array.from(ages, (age) => byAge[age]);
};
