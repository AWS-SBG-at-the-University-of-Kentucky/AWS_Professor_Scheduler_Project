import catalog from './data/course-credits.json' with { type: 'json' };
import type { Course, CreditRule, State } from './domain';

export const CREDIT_CATALOG_VERSION = catalog.version;
export const CREDIT_CATALOG_SOURCE = catalog.source;
export const COURSE_CREDIT_RULES: Record<string, CreditRule> = catalog.courses;
export function configuredCourse(course: Course): Course {
  const rule = COURSE_CREDIT_RULES[course.id];
  return rule ? { ...course, credits: rule.max, creditRule: { ...rule } } : course;
}

// Upgrade real, previously saved UK planning data without replacing preferences or assignments.
// Revisions change so an approval opened against the prior credit hours cannot bypass revalidation.
export function applyCatalogCredits(input: State): State {
  if (!input.sections.some(s => s.id.startsWith('UK-'))) return input;
  const courses = input.courses.map(configuredCourse);
  const changed = courses.some((course, i) => JSON.stringify(course) !== JSON.stringify(input.courses[i]));
  if (!changed && input.creditCatalogVersion === CREDIT_CATALOG_VERSION) return input;
  const updates = courses.filter((c, i) => c.credits !== input.courses[i].credits).map(c => `${c.id}: ${c.credits}`);
  return { ...input, courses, creditCatalogVersion: CREDIT_CATALOG_VERSION, revision: input.revision + 1, audit: [{ id: crypto.randomUUID(), at: new Date().toISOString(), actor: 'Configured course catalog', action: 'Catalog credit hours applied', detail: `User-supplied ${CREDIT_CATALOG_SOURCE.catalog}; variable courses use the maximum.${updates.length ? ` Updated ${updates.join('; ')}.` : ''} Saved preferences and assignments retained; affected teaching loads require review.` }, ...input.audit] };
}
