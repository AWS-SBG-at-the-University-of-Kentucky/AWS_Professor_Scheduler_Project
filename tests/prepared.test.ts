import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPreparedState, PREPARED_CATALOGS } from '../src/prepared';
import { assess, overlaps } from '../src/matching';
import { applyCommand, LocalAdapter, STORAGE_KEY } from '../src/store';

const scheduler = { role: 'scheduler' as const, facultyId: '' };
describe('prepared UK offerings', () => {
  it('reconciles every spreadsheet row to one component, without invented assignments or faculty qualifications', () => {
    const state = createPreparedState('spring-2027');
    expect(state.sections).toHaveLength(260); expect(state.courses).toHaveLength(62); expect(state.faculty).toHaveLength(45);
    const rows = state.sections.flatMap(s => s.source!.rows);
    expect(rows).toHaveLength(286); expect(new Set(rows).size).toBe(286);
    expect([...rows].sort((a, b) => a - b)).toEqual(Array.from({ length: 286 }, (_, i) => i + 2));
    expect(state.sections.flatMap(s => s.components!)).toHaveLength(286);
    expect(state.assignments).toEqual([]);
    expect(state.faculty.every(f => f.qualified.length === 0 && f.maxCredits === 0)).toBe(true);
    expect(state.faculty.some(f => f.name === 'Isaac Batts')).toBe(true);
    expect(state.faculty.some(f => f.name === 'Maya Chen')).toBe(false);
    expect(state.preferences.every(p => p.status === 'draft' && !p.availability.length)).toBe(true);
  });
  it('retains lecture/lab rooms, time ranges and component dates under one section identity', () => {
    const section = createPreparedState('spring-2027').sections.find(s => s.courseId === 'CS 115' && s.number === '001')!;
    expect(section.externalId).toBe('97310242'); expect(section.components).toHaveLength(2);
    expect(section.meetings).toHaveLength(4);
    expect(section.meetings.filter(m => m.day === 'Mon').map(m => m.start).sort()).toEqual(['09:00', '10:00']);
    expect(new Set(section.components!.map(c => c.room)).size).toBe(2);
    expect(section.components!.every(c => c.startDate.startsWith('2027-01') && c.endDate.startsWith('2027-05'))).toBe(true);
  });
  it('preserves section-specific special-topic titles', () => {
    const state = createPreparedState('spring-2027');
    const topics = state.sections.filter(s => s.courseId === 'CS 485G').map(s => s.title);
    expect(new Set(topics).size).toBe(4);
    expect(topics).toContain('TOPS IN COMPUTER SCI: DATA ETHICS');
  });
  it('keeps courses absent from the supplied PDF unknown and allows confirmation only for those courses', () => {
    const state = createPreparedState('spring-2027');
    expect(state.courses.filter(c => !c.creditRule && c.credits === 0)).toHaveLength(17);
    expect(state.courses.find(c => c.id === 'CS 485G')!.credits).toBe(4);
    const section = state.sections.find(s => s.courseId === 'CS 465')!;
    const faculty = state.faculty[0]; faculty.qualified = ['CS 465']; faculty.maxCredits = 9;
    state.preferences.find(p => p.facultyId === faculty.id)!.availability = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(day => ({ day: day as 'Mon', start: '00:00', end: '23:59' }));
    expect(assess(state, section, faculty).reasons).toEqual(['Course credits need confirmation']);
    const confirmed = applyCommand(state, scheduler, { type: 'course-credits', courseId: 'CS 465', credits: 3 }, 0);
    expect(assess(confirmed, section, faculty).eligible).toBe(true);
    expect(state.courses.find(c => c.id === 'CS 465')!.credits).toBe(0);
    expect(() => applyCommand(state, scheduler, { type: 'course-credits', courseId: 'CS 115', credits: 4 }, 0)).toThrow('fixed by the configured catalog');
  });
  it('does not mistake unscheduled midnight placeholders for real meetings', () => {
    const state = createPreparedState('spring-2027'), section = state.sections.find(s => s.status === 'unscheduled')!;
    expect(section.meetings).toEqual([]);
    expect(assess(state, section, state.faculty[0]).reasons).toContain('Meeting times need review');
  });
  it('considers dates when checking two otherwise overlapping meetings', () => {
    const a = { day: 'Mon' as const, start: '09:00', end: '10:00', startDate: '2027-01-11', endDate: '2027-03-01' };
    expect(overlaps(a, { ...a, startDate: '2027-03-02', endDate: '2027-05-07' })).toBe(false);
    expect(overlaps(a, { ...a, startDate: '2027-02-01' })).toBe(true);
  });
  it('refuses unknown terms and returns independent mutable snapshots', () => {
    expect(() => createPreparedState('fall-2027')).toThrow('not been prepared');
    createPreparedState('spring-2027').sections.pop();
    expect(PREPARED_CATALOGS[0].sections).toHaveLength(260);
    expect(createPreparedState('spring-2027').sections).toHaveLength(260);
  });
});

describe('prepared-term persistence', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('keeps old demo data intact, loads real offerings automatically, and persists confirmations', async () => {
    const data = new Map([['facultyplan.demo.v1', '{"old":"work"}']]);
    vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) });
    vi.stubGlobal('navigator', { locks: { request: async (_key: string, run: () => unknown) => run() } });
    const adapter = new LocalAdapter();
    expect((await adapter.load()).sections).toHaveLength(260);
    await adapter.execute(scheduler, { type: 'course-credits', courseId: 'CS 465', credits: 3 }, 0);
    expect((await new LocalAdapter().load()).courses.find(c => c.id === 'CS 465')!.credits).toBe(3);
    expect(data.get('facultyplan.demo.v1')).toBe('{"old":"work"}');
    expect(data.has(STORAGE_KEY)).toBe(true);
    const reset = await adapter.reset();
    expect(reset.sections).toHaveLength(260); expect(reset.courses.find(c => c.id === 'CS 465')!.credits).toBe(0); expect(reset.revision).toBe(2);
  });
});
