import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSeed } from '../src/seed';
import { previewImport, parseTime, suggestMapping, type ImportRequest } from '../src/importing';
import { applyCommand, LocalAdapter, STORAGE_KEY } from '../src/store';
import { parseCsv } from '../src/workbook';
import type { Identity, State } from '../src/domain';

const scheduler: Identity = { role: 'scheduler', facultyId: 'FAC-001' };
const faculty: Identity = { role: 'faculty', facultyId: 'FAC-001' };
const headers = ['Course', 'Title', 'Section', 'Credits', 'Days', 'Start', 'End', 'Room', 'Seats', 'CRN', 'Instructor'];
const row = ['CS115', 'Programming I', '001', '3', 'MWF', '9:00 AM', '9:50 AM', 'Science 101', '30', '12345', 'Maya Chen'];
const request = (data = [row]): ImportRequest => ({ file: 'offerings.csv', sheet: 'CSV', rows: [headers, ...data], headerRow: 0, mapping: suggestMapping(headers), replacement: false });
const empty = (): State => ({ ...createSeed(), courses: [], sections: [], assignments: [] });
const publish = (state = empty(), req = request()) => applyCommand(state, scheduler, { type: 'import', request: req }, state.revision);

describe('spreadsheet boundary', () => {
  it('reads quoted commas, multiline fields, escaped quotes, BOM, and CRLF without losing leading zeros', () => {
    expect(parseCsv('\uFEFFCode,Section,Title\r\nCS115,001,"Hello, \"\"world\"\"\nline two"\r\n')).toEqual([['Code', 'Section', 'Title'], ['CS115', '001', 'Hello, "world"\nline two']]);
  });
  it('rejects malformed CSV rather than silently shifting columns', () => {
    expect(() => parseCsv('a,"broken')).toThrow('unclosed');
    expect(() => parseCsv('"hello"unexpected,other')).toThrow('Malformed');
  });
  it('normalizes 12-hour times and Excel numeric fractions', () => {
    expect(parseTime('12:00 AM')).toBe('00:00'); expect(parseTime('12:00 PM')).toBe('12:00');
    expect(parseTime('0.375')).toBe('09:00'); expect(parseTime('9:00:00')).toBe('09:00');
    expect(() => parseTime('25:00')).toThrow(); expect(() => parseTime('13:00 PM')).toThrow();
  });
  it('requires explicit mappings and does not reuse a source column', () => {
    const req = request(); delete req.mapping.courseId;
    expect(previewImport(empty(), req).errors).toContain('Map the Course code column.');
    req.mapping.courseId = req.mapping.name;
    expect(previewImport(empty(), req).errors.join()).toContain('mapped only once');
  });
});

describe('import validation and publishing', () => {
  it('normalizes course codes, retains section identity/source values, and never assigns a source instructor', () => {
    const state = publish(); expect(state.sections[0]).toMatchObject({ courseId: 'CS 115', number: '001', externalId: '12345', sourceInstructor: 'Maya Chen', source: { rows: [2], file: 'offerings.csv' } });
    expect(state.sections[0].meetings.map(m => m.day)).toEqual(['Mon', 'Wed', 'Fri']);
    expect(state.assignments).toEqual([]); expect(state.imports[0].sourceRows).toEqual(request().rows);
    expect(state.audit[0].action).toBe('Spreadsheet published');
  });
  it('merges multiple meeting rows while rejecting duplicate and conflicting rows', () => {
    const second = [...row]; second[4] = 'TR'; second[5] = '13:00'; second[6] = '14:00';
    expect(publish(empty(), request([row, second])).sections[0].meetings).toHaveLength(5);
    expect(previewImport(empty(), request([row, row])).errors.join()).toContain('Duplicate');
    second[7] = 'Different room';
    expect(previewImport(empty(), request([row, second])).errors.join()).toContain('Conflicting details');
  });
  it('rejects official IDs reused across sections and conflicting IDs for the same section', () => {
    const second = [...row]; second[2] = '002';
    expect(previewImport(empty(), request([row, second])).errors.join()).toContain('different sections');
    second[2] = '001'; second[9] = '9876';
    expect(previewImport(empty(), request([row, second])).errors.join()).toContain('Different official IDs');
  });
  it('reports exact source rows and rejects invalid times, days, formula values and unsafe section labels', () => {
    for (const [column, value] of [[5, '25:00'], [4, 'Sat'], [0, '#FORMULA!'], [2, '<img src=x>']] as const) {
      const invalid = [...row]; invalid[column] = value;
      expect(previewImport(empty(), request([invalid])).errors[0]).toMatch(/^Row 2:/);
    }
  });
  it('does not publish any rows when one row is invalid', () => {
    const original = empty(), bad = [...row]; bad[8] = '-1'; bad[2] = '002'; bad[9] = '12346';
    expect(() => publish(original, request([row, bad]))).toThrow('Capacity');
    expect(original.sections).toEqual([]); expect(original.imports).toEqual([]);
  });
  it('retains TBA offerings while excluding them from assignments', () => {
    const tba = [...row]; tba[4] = 'TBA'; tba[5] = ''; tba[6] = '';
    const state = publish(empty(), request([tba]));
    expect(state.sections[0].status).toBe('unscheduled');
    expect(() => applyCommand(state, scheduler, { type: 'approve', sectionId: state.sections[0].id, facultyId: 'FAC-001', reason: '' }, state.revision)).toThrow('no longer eligible');
  });
  it('makes identical reuploads a no-op and updates changed offerings in place', () => {
    const state = publish(), id = state.sections[0].id;
    expect(previewImport(state, request()).changes[0].kind).toBe('unchanged');
    expect(() => publish(state)).toThrow('already current');
    const changed = [...row]; changed[7] = 'Science 202';
    const updated = publish(state, request([changed]));
    expect(updated.sections).toHaveLength(1); expect(updated.sections[0].id).toBe(id);
    expect(updated.sections[0].room).toBe('Science 202');
    expect(updated.preferences).toEqual(state.preferences);
  });
  it('preserves absent sections on partial uploads and marks them canceled only for complete replacement', () => {
    const state = publish(), second = [...row]; second[2] = '002'; second[9] = '54321';
    const partial = publish(state, request([second]));
    expect(partial.sections).toHaveLength(2); expect(partial.sections[0].status).toBe('active');
    const full = publish(state, { ...request([second]), replacement: true });
    expect(full.sections[0].status).toBe('canceled'); expect(full.imports[0].canceled).toBe(1);
  });
  it('preserves valid approved assignments and blocks invalidating time changes or cancellation', () => {
    const state = createSeed(), section = state.sections[0];
    const unchanged = ['CS101', state.courses[0].name, '001', '3', 'MWF', '09:00', '09:50', 'New room', '40', '', ''];
    expect(publish(state, request([unchanged])).assignments).toEqual(state.assignments);
    unchanged[5] = '07:00'; unchanged[6] = '07:50';
    expect(() => publish(state, request([unchanged]))).toThrow('approved assignment would become invalid');
    expect(() => publish(state, { ...request(), replacement: true })).toThrow('Section canceled');
    expect(state.sections[0]).toEqual(section);
  });
  it('checks credit changes against all affected approved assignments', () => {
    const state = createSeed(), changed = ['CS101', state.courses[0].name, '001', '12', 'MWF', '09:00', '09:50', 'Science 100', '40', '', ''];
    expect(() => publish(state, request([changed]))).toThrow('Exceeds teaching capacity');
  });
  it('requires explicit reconciliation before an import overwrites a local override', () => {
    let state = publish(); state.sections[0].overrideReason = 'Temporary room correction';
    const changed = [...row]; changed[7] = 'Other room';
    expect(() => publish(state, request([changed]))).toThrow('local override exists');
    state = applyCommand(state, scheduler, { type: 'clear-override', sectionId: state.sections[0].id, reason: 'Advisor confirmed new room' }, state.revision);
    expect(publish(state, request([changed])).sections[0].room).toBe('Other room');
  });
  it('rejects unauthorized imports and stale previews', () => {
    const state = empty();
    expect(() => applyCommand(state, faculty, { type: 'import', request: request() }, 0)).toThrow('Only a scheduler');
    expect(() => applyCommand(publish(), scheduler, { type: 'import', request: request() }, 0)).toThrow('out of date');
  });
});

describe('batch approvals', () => {
  it('saves a valid batch once and rejects an entire overlapping batch without mutation', () => {
    const state = createSeed(); state.assignments = [];
    const selections = ['SEC-001', 'SEC-002'].map(sectionId => ({ sectionId, facultyId: 'FAC-001', reason: 'Reviewed together' }));
    const command = { type: 'approve-batch' as const, selections };
    expect(applyCommand(state, scheduler, command, 0)).toMatchObject({ revision: 1, assignments: expect.any(Array) });
    expect(applyCommand(state, scheduler, command, 0).assignments).toHaveLength(2);
    state.sections[1].meetings = structuredClone(state.sections[0].meetings);
    expect(() => applyCommand(state, scheduler, command, 0)).toThrow('no longer eligible');
    expect(state.assignments).toEqual([]);
  });
});

describe('semester persistence and migration', () => {
  afterEach(() => vi.unstubAllGlobals());
  function storage() {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { get length() { return data.size; }, key: (i: number) => [...data.keys()][i] ?? null, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) });
    vi.stubGlobal('navigator', { locks: { request: async (_: string, run: () => unknown) => run() } });
    return data;
  }
  it('reads compatible planning snapshots without discarding assignments', async () => {
    const data = storage(), legacy = { ...createSeed() } as Partial<ReturnType<typeof createSeed>>;
    delete legacy.term; delete legacy.imports; data.set(STORAGE_KEY, JSON.stringify(legacy));
    const state = await new LocalAdapter().load(); expect(state.assignments).toHaveLength(12); expect(state.term.name).toBe('Spring 2027');
  });
  it('lists only prepared semesters and refuses unavailable semester IDs', async () => {
    storage(); const adapter = new LocalAdapter();
    expect(await adapter.listTerms()).toEqual([{ id: 'spring-2027', name: 'Spring 2027' }]);
    expect((await adapter.load()).sections).toHaveLength(260);
    await expect(adapter.load('fall-2027')).rejects.toThrow('not been prepared');
  });
  it('does not partially persist confirmed credits when browser storage is full', async () => {
    storage(); const adapter = new LocalAdapter(); await adapter.load();
    const previous = localStorage.getItem(STORAGE_KEY);
    vi.stubGlobal('localStorage', { getItem: () => previous, setItem: () => { throw new Error('quota'); } });
    await expect(adapter.execute(scheduler, { type: 'course-credits', courseId: 'CS 465', credits: 3 }, 0)).rejects.toThrow('Nothing was saved');
    expect(localStorage.getItem(STORAGE_KEY)).toBe(previous);
  });
});
