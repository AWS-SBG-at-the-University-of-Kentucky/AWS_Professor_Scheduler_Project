import spring2027 from './data/spring-2027.json' with { type: 'json' };
import type { Course, Faculty, Section, State, Term } from './domain';
import { configuredCourse, CREDIT_CATALOG_VERSION } from './credits';

export type PreparedCatalog = { term: Term; source: { file: string; sheet: string; sha256: string; rows: number; startDate: string; endDate: string }; courses: Course[]; sections: Section[]; faculty: Faculty[] };
// A semester becomes available only when its own reviewed dataset is bundled here.
// Never copy meeting times from another term or silently turn an unavailable term into an empty one.
export const PREPARED_CATALOGS: PreparedCatalog[] = [{ ...spring2027, courses: spring2027.courses.map(configuredCourse) } as PreparedCatalog];
export function createPreparedState(termId: string): State {
  const catalog = PREPARED_CATALOGS.find(c => c.term.id === termId);
  if (!catalog) throw new Error('Offerings for this semester have not been prepared.');
  return structuredClone({ version: 1, revision: 0, creditCatalogVersion: CREDIT_CATALOG_VERSION, term: catalog.term, imports: [], courses: catalog.courses, sections: catalog.sections, faculty: catalog.faculty, assignments: [], preferences: catalog.faculty.map(f => ({ facultyId: f.id, rankedCourses: [], availability: [], preferred: [], status: 'draft' as const, updatedAt: '' })), audit: [] });
}
