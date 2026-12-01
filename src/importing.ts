import { DAYS, type Course, type Day, type Meeting, type Section, type State } from './domain';
import { assess } from './matching';

export const IMPORT_FIELDS = [
  ['courseId', 'Course code', true, ['course', 'coursecode', 'courseid', 'coursenumber', 'catalognumber']],
  ['subject', 'Subject (when course number is separate)', false, ['subject', 'subjectcode', 'prefix']],
  ['name', 'Course title', true, ['title', 'coursetitle', 'coursename', 'name']],
  ['number', 'Section number', true, ['section', 'sectionnumber', 'sec']],
  ['credits', 'Credit hours', true, ['credits', 'credithours', 'hours']],
  ['days', 'Meeting days', true, ['days', 'meetingdays']],
  ['start', 'Start time', true, ['start', 'starttime', 'begintime']],
  ['end', 'End time', true, ['end', 'endtime']],
  ['room', 'Room', false, ['room', 'location']],
  ['seats', 'Capacity', true, ['capacity', 'seats', 'maxenrollment']],
  ['externalId', 'Official section ID / CRN', false, ['crn', 'sectionid', 'officialsectionid']],
  ['sourceInstructor', 'Source instructor (reference only)', false, ['instructor', 'professor', 'faculty']],
] as const;
export type ImportField = typeof IMPORT_FIELDS[number][0];
export type Mapping = Partial<Record<ImportField, number>>;
export type Sheet = { name: string; rows: string[][] };
export type ImportRequest = { file: string; sheet: string; headerRow: number; rows: string[][]; mapping: Mapping; replacement: boolean };
export type ImportChange = { kind: 'added' | 'updated' | 'unchanged' | 'canceled'; label: string; detail: string; rows: number[] };
export type ImportPreview = { courses: Course[]; sections: Section[]; changes: ImportChange[]; errors: string[]; warnings: string[]; added: number; updated: number; canceled: number };
export const normalizeHeader = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
export function suggestMapping(headers: string[]): Mapping {
  return Object.fromEntries(IMPORT_FIELDS.flatMap(([field, , , aliases]) => {
    const index = headers.findIndex(h => (aliases as readonly string[]).includes(normalizeHeader(h)));
    return index < 0 ? [] : [[field, index]];
  }));
}
export function parseTime(value: string): string {
  const input = value.trim();
  // Excel stores times as fractions of one day. Round to a minute, never guess a date serial.
  if (/^(?:0(?:\.\d+)?|\.\d+)$/.test(input)) {
    const mins = Math.round(Number(input) * 1440);
    if (mins >= 0 && mins < 1440) return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  }
  const match = /^(\d{1,2}):(\d{2})(?::00)?\s*(AM|PM)?$/i.exec(input);
  if (!match) throw new Error(`Invalid time "${input}"; use HH:MM or h:mm AM/PM.`);
  let h = Number(match[1]); const m = Number(match[2]);
  if (m > 59 || (match[3] ? h < 1 || h > 12 : h > 23)) throw new Error(`Invalid time "${input}".`);
  if (match[3]) h = h % 12 + (match[3].toUpperCase() === 'PM' ? 12 : 0);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
function parseDays(value: string): Day[] {
  let text = value.toLowerCase().replace(/monday|mon/g, 'm').replace(/tuesday|tues|tue|tu/g, 't').replace(/wednesday|weds|wed/g, 'w').replace(/thursday|thurs|thur|thu|th/g, 'r').replace(/friday|fri/g, 'f').replace(/[\s,;/&-]/g, '');
  if (!/^[mtwrf]+$/.test(text)) throw new Error(`Unsupported meeting days "${value}"; use Mon/Wed/Fri or MWF, TR. Weekend meetings require a model extension.`);
  const letters = ['m', 't', 'w', 'r', 'f'];
  return DAYS.filter((_, i) => text.includes(letters[i]));
}
const courseCode = (s: string) => s.trim().toUpperCase().replace(/^([A-Z]+)\s*-?\s*(\d[\w-]*)$/, '$1 $2');
const sectionKey = (s: Pick<Section, 'courseId' | 'number'>) => `${s.courseId}\u0000${s.number}`;
function sectionValues(s: Section) {
  return JSON.stringify([s.courseId, s.number, s.meetings, s.seats, s.room, s.externalId || '', s.status || 'active', s.sourceInstructor || '']);
}
export function previewImport(state: State, request: ImportRequest): ImportPreview {
  const result: ImportPreview = { courses: structuredClone(state.courses), sections: structuredClone(state.sections), changes: [], errors: [], warnings: [], added: 0, updated: 0, canceled: 0 };
  const { mapping, rows, headerRow } = request;
  const fail = (message: string) => { result.errors.push(message); };
  if (!request.file || !request.sheet || rows.length > 10001 || rows.some(r => r.length > 100) || JSON.stringify(rows).length > 8_000_000) fail('Choose a file with at most 10,000 data rows, 100 columns, and 8 MB of extracted text.');
  if (!Number.isInteger(headerRow) || headerRow < 0 || headerRow >= rows.length) fail('Choose a valid header row.');
  for (const [field, label, required] of IMPORT_FIELDS) {
    const col = mapping[field];
    if (required && col === undefined) fail(`Map the ${label} column.`);
    if (col !== undefined && (!Number.isInteger(col) || col < 0 || col >= (rows[headerRow]?.length ?? 0))) fail(`Invalid mapping for ${label}.`);
  }
  const mapped = Object.values(mapping);
  if (new Set(mapped).size !== mapped.length) fail('Each source column can be mapped only once.');
  if (result.errors.length) return result;
  const imported = new Map<string, Section>();
  const seenCourses = new Map<string, Course>();
  const seenExternal = new Map<string, string>();
  const seenNatural = new Map<string, string>();
  const officialMatch = new Map(state.sections.filter(s => s.externalId).map(s => [s.externalId!, s]));
  const naturalMatch = new Map(state.sections.map(s => [sectionKey(s), s]));
  for (let index = headerRow + 1; index < rows.length; index++) {
    const row = rows[index];
    if (!row.some(c => c.trim())) continue;
    const get = (key: ImportField) => mapping[key] === undefined ? '' : (row[mapping[key]!] ?? '').trim();
    try {
      if (Object.keys(mapping).some(key => get(key as ImportField).startsWith('#FORMULA!'))) throw new Error('Formula cells cannot be imported. Export calculated values first.');
      const rawCode = get('courseId');
      const id = courseCode(/^\d/.test(rawCode) && get('subject') ? `${get('subject')} ${rawCode}` : rawCode), number = get('number'), name = get('name');
      if (!/^[A-Z]+ \d[\w-]*$/.test(id) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(number) || !name || name.length > 250) throw new Error('Provide a course code such as CS 115, an alphanumeric section number (hyphens, dots, underscores allowed), and course title.');
      const credits = Number(get('credits')), seats = Number(get('seats'));
      if (!get('credits') || !Number.isFinite(credits) || credits <= 0 || credits > 24) throw new Error('Credits must be greater than 0 and no more than 24.');
      if (!get('seats') || !Number.isInteger(seats) || seats < 1 || seats > 500) throw new Error('Capacity must be a whole number from 1 to 500.');
      const daysText = get('days'), start = get('start'), end = get('end');
      const tba = (s: string) => !s || /^(tba|arr|arranged|online|async|asynchronous)$/i.test(s);
      const pending = [daysText, start, end].every(tba);
      let meetings: Meeting[] = [];
      if (!pending) {
        const days = parseDays(daysText), from = parseTime(start), to = parseTime(end);
        if (from >= to) throw new Error('Start time must be before end time; overnight meetings are unsupported.');
        meetings = days.map(day => ({ day, start: from, end: to }));
      }
      const existingCourse = state.courses.find(c => c.id === id);
      const course: Course = { id, name, credits, area: existingCourse?.area ?? 'Imported', ...(existingCourse?.creditRule ? { credits: existingCourse.credits, creditRule: existingCourse.creditRule } : {}) };
      const previousCourse = seenCourses.get(id);
      if (previousCourse && JSON.stringify(previousCourse) !== JSON.stringify(course)) throw new Error(`Conflicting title or credits for ${id}.`);
      seenCourses.set(id, course);
      const natural = `${id}\u0000${number}`, externalId = get('externalId');
      if (externalId.length > 100 || get('room').length > 250 || get('sourceInstructor').length > 250) throw new Error('Official IDs must be at most 100 characters; room and instructor at most 250.');
      if (seenNatural.has(natural) && seenNatural.get(natural) !== externalId) throw new Error('Different official IDs for the same course and section.');
      seenNatural.set(natural, externalId);
      if (externalId && seenExternal.has(externalId) && seenExternal.get(externalId) !== natural) throw new Error(`Official section ID ${externalId} is used for different sections.`);
      if (externalId) seenExternal.set(externalId, natural);
      const byOfficial = externalId ? officialMatch.get(externalId) : undefined, byNatural = naturalMatch.get(natural);
      if (byOfficial && byNatural && byOfficial.id !== byNatural.id) throw new Error('Official ID and course/section identify different existing records.');
      const existing = byOfficial ?? byNatural;
      if (existing?.externalId && externalId && existing.externalId !== externalId) throw new Error('Official section ID changed. Resolve the identity before importing.');
      const section: Section = { id: existing?.id ?? `import:${encodeURIComponent(externalId || natural)}`, courseId: id, number, meetings, seats, room: get('room'), externalId: externalId || existing?.externalId, sourceInstructor: get('sourceInstructor'), status: pending ? 'unscheduled' : 'active', source: { file: request.file, sheet: request.sheet, rows: [index + 1] } };
      const earlier = imported.get(section.id);
      if (earlier) {
        if (sectionValues({ ...earlier, meetings: [] }) !== sectionValues({ ...section, meetings: [] })) throw new Error('Conflicting details in repeated rows for the same section.');
        if (!meetings.length || meetings.some(m => earlier.meetings.some(p => p.day === m.day && p.start < m.end && m.start < p.end))) throw new Error('Duplicate or overlapping meeting rows for the same section.');
        earlier.meetings.push(...meetings); earlier.source!.rows.push(index + 1);
      } else imported.set(section.id, section);
    } catch (error) { fail(`Row ${index + 1}: ${(error as Error).message}`); }
  }
  if (!imported.size && !result.errors.length) fail('The selected worksheet has no data rows.');
  for (const c of seenCourses.values()) {
    const index = result.courses.findIndex(p => p.id === c.id);
    if (index < 0) result.courses.push(c); else result.courses[index] = c;
  }
  for (const incoming of imported.values()) {
    incoming.meetings.sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.start.localeCompare(b.start));
    const existing = state.sections.find(s => s.id === incoming.id);
    const oldCourse = state.courses.find(c => c.id === incoming.courseId), newCourse = seenCourses.get(incoming.courseId);
    const changed = !existing || sectionValues(existing) !== sectionValues(incoming) || JSON.stringify(oldCourse) !== JSON.stringify(newCourse);
    const kind = !existing ? 'added' : changed ? 'updated' : 'unchanged';
    if (existing?.overrideReason && changed) fail(`${incoming.courseId} ${incoming.number}: a local override exists. Reconcile the override before publishing this change.`);
    const next = { ...incoming, overrideReason: existing?.overrideReason };
    const index = result.sections.findIndex(s => s.id === incoming.id);
    if (index < 0) result.sections.push(next); else result.sections[index] = changed ? next : existing!;
    if (kind !== 'unchanged') result[kind]++;
    result.changes.push({ kind, label: `${incoming.courseId} · ${incoming.number}`, detail: incoming.status === 'unscheduled' ? 'Meeting times need review; excluded from matching' : existing ? 'Compare imported values with current data' : 'New offering', rows: incoming.source!.rows });
    if (incoming.status === 'unscheduled') result.warnings.push(`${incoming.courseId} ${incoming.number}: meeting times are not set. Assignment is disabled.`);
    if (incoming.sourceInstructor) result.warnings.push(`${incoming.courseId} ${incoming.number}: source instructor is reference information, not an approved assignment.`);
  }
  for (const existing of state.sections.filter(s => !imported.has(s.id) && s.status !== 'canceled')) {
    if (request.replacement) {
      result.sections = result.sections.map(s => s.id === existing.id ? { ...s, status: 'canceled' } : s);
      result.canceled++;
      result.changes.push({ kind: 'canceled', label: `${existing.courseId} · ${existing.number}`, detail: 'Missing from this complete replacement', rows: [] });
    }
  }
  if (!request.replacement) result.warnings.push('Update mode: sections absent from this file are kept.');
  const proposed = { ...state, courses: result.courses, sections: result.sections };
  for (const assignment of state.assignments) {
    const section = result.sections.find(s => s.id === assignment.sectionId)!;
    const candidate = assess({ ...proposed, assignments: state.assignments.filter(a => a.id !== assignment.id) }, section, state.faculty.find(f => f.id === assignment.facultyId)!);
    if (!candidate.eligible) fail(`${section.courseId} ${section.number}: approved assignment would become invalid (${candidate.reasons.join('; ')}). Resolve it before publishing.`);
  }
  if (result.errors.length > 200) result.errors = [...result.errors.slice(0, 200), 'More errors omitted. Correct the file and preview again.'];
  return result;
}
