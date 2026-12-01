import { describe, expect, it } from 'vitest';
import { applyCatalogCredits, COURSE_CREDIT_RULES, CREDIT_CATALOG_VERSION } from '../src/credits';
import { createPreparedState } from '../src/prepared';
import { assess, assignedCredits } from '../src/matching';
import { creditText, hasKnownCredits } from '../src/domain';

describe('user-supplied course credit catalog', () => {
  it('contains all 87 parsed entries and applies the catalog maximum for each range', () => {
    expect(Object.keys(COURSE_CREDIT_RULES)).toHaveLength(87);
    for (const [id, credits] of Object.entries({ 'CS 100': 1, 'CS 115': 3, 'CS 215': 4, 'CS 275': 4, 'CS 395': 2, 'CS 485G': 4, 'CS 611': 9, 'CS 612': 3, 'CS 748': 0, 'CS 749': 0, 'CS 767': 2, 'CS 768': 6, 'CS 769': 12 })) expect(COURSE_CREDIT_RULES[id].max).toBe(credits);
    for (const rule of Object.values(COURSE_CREDIT_RULES)) {
      expect(rule.max).toBeGreaterThanOrEqual(rule.min); expect(rule.page).toBeGreaterThanOrEqual(1); expect(rule.page).toBeLessThanOrEqual(10);
    }
    const state = createPreparedState('spring-2027');
    expect(state.courses.filter(c => c.creditRule)).toHaveLength(45);
    expect(state.courses.find(c => c.id === 'CS 485G')!.credits).toBe(4);
  });
  it('distinguishes a documented zero-credit course from a missing credit value', () => {
    const state = createPreparedState('spring-2027');
    const zero = state.courses.find(c => c.id === 'CS 748')!, unknown = state.courses.find(c => c.id === 'CS 465')!;
    expect(creditText(zero)).toBe('0 credits'); expect(hasKnownCredits(zero)).toBe(true);
    expect(creditText(unknown)).toBe('Credits unknown'); expect(hasKnownCredits(unknown)).toBe(false);
    const section = state.sections.find(s => s.courseId === zero.id)!;
    section.meetings = [{ day: 'Mon', start: '09:00', end: '10:00' }]; section.status = 'active';
    expect(assess(state, section, state.faculty[0]).reasons).not.toContain('Course credits need confirmation');
  });
  it('upgrades existing planning data once without clearing preferences or assignments', () => {
    const legacy = createPreparedState('spring-2027');
    delete legacy.creditCatalogVersion;
    for (const course of legacy.courses) { delete course.creditRule; course.credits = course.id === 'CS 115' ? 3 : 0; }
    legacy.revision = 7;
    const faculty = legacy.faculty.find(f => f.name === 'Isaac Batts')!;
    const preference = legacy.preferences.find(p => p.facultyId === faculty.id)!;
    preference.rankedCourses = ['CS 115']; preference.status = 'submitted'; preference.availability = [{ day: 'Mon', start: '08:00', end: '18:00' }];
    legacy.assignments = [{ id: 'existing', facultyId: faculty.id, sectionId: legacy.sections.find(s => s.courseId === 'CS 115')!.id, approvedAt: '2026-12-01T22:00:00Z', reason: 'Existing approval' }];
    const migrated = applyCatalogCredits(legacy);
    expect(migrated.preferences).toEqual(legacy.preferences); expect(migrated.assignments).toEqual(legacy.assignments);
    expect(migrated.creditCatalogVersion).toBe(CREDIT_CATALOG_VERSION); expect(migrated.revision).toBe(8);
    expect(migrated.courses.find(c => c.id === 'CS 215')!.credits).toBe(4);
    expect(migrated.audit[0].action).toBe('Catalog credit hours applied');
    expect(applyCatalogCredits(migrated)).toBe(migrated);
    expect(legacy.creditCatalogVersion).toBeUndefined(); expect(legacy.revision).toBe(7);
  });
  it('recalculates approved loads using updated hours while keeping the assignments available for review', () => {
    const legacy = createPreparedState('spring-2027'); delete legacy.creditCatalogVersion;
    const faculty = legacy.faculty[0]; faculty.maxCredits = 6; faculty.qualified = ['CS 115', 'CS 215'];
    for (const course of legacy.courses) { delete course.creditRule; if (faculty.qualified.includes(course.id)) course.credits = 3; }
    const sections = ['CS 115', 'CS 215'].map(code => legacy.sections.find(s => s.courseId === code)!);
    legacy.assignments = sections.map((s, i) => ({ id: `approved-${i}`, sectionId: s.id, facultyId: faculty.id, approvedAt: '', reason: 'Existing' }));
    expect(assignedCredits(legacy, faculty.id)).toBe(6);
    const migrated = applyCatalogCredits(legacy);
    expect(assignedCredits(migrated, faculty.id)).toBe(7); expect(migrated.assignments).toHaveLength(2);
    expect(assess({ ...migrated, assignments: migrated.assignments.slice(1) }, sections[0], faculty).reasons).toContain('Exceeds teaching capacity');
  });
});
