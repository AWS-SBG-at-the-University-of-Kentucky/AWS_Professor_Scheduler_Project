import { DEFAULT_TERM, type AuditEvent, type Faculty, type Identity, type Preference, type Section, type State, type Term } from './domain';
import { assess, assignedCredits, recommendations, validatePreference } from './matching';
import { createPreparedState, PREPARED_CATALOGS } from './prepared';
import { previewImport, type ImportRequest } from './importing';
import { applyCatalogCredits } from './credits';

// Keep prior synthetic/import experiments intact in their original storage namespace.
export const STORAGE_KEY = 'facultyplan.uk.v1';
export class DemoError extends Error {
  constructor(message: string, public code = 'VALIDATION') { super(message); }
}
export type Command =
  | { type: 'preference'; preference: Preference }
  | { type: 'approve'; sectionId: string; facultyId: string; reason: string }
  | { type: 'remove'; assignmentId: string; reason: string }
  | { type: 'faculty'; faculty: Faculty }
  | { type: 'course-credits'; courseId: string; credits: number }
  | { type: 'section'; section: Section }
  | { type: 'clear-override'; sectionId: string; reason: string }
  | { type: 'import'; request: ImportRequest }
  | { type: 'approve-batch'; selections: { sectionId: string; facultyId: string; reason: string }[] };

// Pure command handler shared by local persistence and tests; future API handlers can use the same rules.
export function applyCommand(input: State, identity: Identity, command: Command, expectedRevision: number): State {
  if (input.revision !== expectedRevision) throw new DemoError('This view is out of date. The latest data has been loaded; review it and try again.', 'CONFLICT');
  if (command.type !== 'preference' && identity.role !== 'scheduler') throw new DemoError('Only a scheduler can perform this action.', 'FORBIDDEN');
  if (command.type === 'approve-batch') {
    if (!command.selections.length || command.selections.length > 100 || new Set(command.selections.map(s => s.sectionId)).size !== command.selections.length) throw new DemoError('Select 1-100 different sections.');
    // Validate the entire batch against its resulting loads and conflicts before any persistence.
    let proposed = input;
    for (const selection of command.selections) proposed = applyCommand(proposed, identity, { type: 'approve', ...selection }, proposed.revision);
    return { ...proposed, revision: input.revision + 1 };
  }
  const state = structuredClone(input);
  const at = new Date().toISOString();
  let event: Omit<AuditEvent, 'id' | 'at' | 'actor'>;
  if (command.type === 'import') {
    const preview = previewImport(state, command.request);
    if (preview.errors.length) throw new DemoError(preview.errors.join('\n'));
    if (!preview.added && !preview.updated && !preview.canceled) throw new DemoError('No changes to publish. This data is already current.');
    state.courses = preview.courses; state.sections = preview.sections;
    state.imports.unshift({ id: crypto.randomUUID(), file: command.request.file, sheet: command.request.sheet, at, added: preview.added, updated: preview.updated, canceled: preview.canceled, mapping: { ...command.request.mapping }, headers: command.request.rows[command.request.headerRow], sourceRows: command.request.rows });
    event = { action: 'Spreadsheet published', detail: `${command.request.file} / ${command.request.sheet}: ${preview.added} added, ${preview.updated} updated, ${preview.canceled} canceled` };
  } else if (command.type === 'clear-override') {
    const section = state.sections.find(s => s.id === command.sectionId);
    if (!section || !command.reason.trim()) throw new DemoError('Choose an existing section and provide a reconciliation reason.');
    delete section.overrideReason;
    event = { action: 'Override reconciled', detail: `${section.courseId} ${section.number}: ${command.reason.trim()}` };
  } else if (command.type === 'preference') {
    const pref = command.preference;
    if (identity.role !== 'faculty' || identity.facultyId !== pref.facultyId) throw new DemoError('You can only edit your own preferences.', 'FORBIDDEN');
    if (!state.faculty.some(f => f.id === pref.facultyId)) throw new DemoError('Faculty member not found.');
    validatePreference(pref, state);
    state.preferences = state.preferences.filter(p => p.facultyId !== pref.facultyId);
    state.preferences.push({ ...pref, updatedAt: at });
    event = { action: pref.status === 'submitted' ? 'Preferences submitted' : 'Draft saved', detail: `${state.faculty.find(f => f.id === pref.facultyId)!.name} updated teaching preferences`, facultyId: pref.facultyId };
  } else if (command.type === 'approve') {
    const candidates = recommendations(state, command.sectionId).filter(c => c.eligible);
    const selected = candidates.find(c => c.faculty.id === command.facultyId);
    if (!selected) throw new DemoError('This assignment is no longer eligible. Review the current recommendations.', 'CONFLICT');
    if (candidates[0].faculty.id !== command.facultyId && !command.reason.trim()) throw new DemoError('Add a reason for selecting a lower-ranked candidate.');
    state.assignments.push({ id: crypto.randomUUID(), sectionId: command.sectionId, facultyId: command.facultyId, reason: command.reason.trim(), approvedAt: at });
    const section = state.sections.find(s => s.id === command.sectionId)!;
    event = { action: 'Assignment approved', detail: `${selected.faculty.name} → ${section.courseId} · ${section.number}${command.reason.trim() ? ` — ${command.reason.trim()}` : ''}`, facultyId: command.facultyId };
  } else if (command.type === 'remove') {
    if (!command.reason.trim()) throw new DemoError('A removal reason is required.');
    const assignment = state.assignments.find(a => a.id === command.assignmentId);
    if (!assignment) throw new DemoError('This assignment has already been removed.', 'CONFLICT');
    state.assignments = state.assignments.filter(a => a.id !== assignment.id);
    const section = state.sections.find(s => s.id === assignment.sectionId)!;
    event = { action: 'Assignment removed', detail: `${state.faculty.find(f => f.id === assignment.facultyId)!.name} · ${section.courseId} · ${section.number} — ${command.reason.trim()}`, facultyId: assignment.facultyId };
  } else if (command.type === 'course-credits') {
    const course = state.courses.find(c => c.id === command.courseId);
    if (course?.creditRule) throw new DemoError(`${course.id} credit hours are fixed by the configured catalog.`);
    if (!course || !Number.isFinite(command.credits) || command.credits <= 0 || command.credits > 24) throw new DemoError('Provide confirmed course credits greater than 0 and no more than 24.');
    course.credits = command.credits;
    if (state.faculty.some(f => assignedCredits(state, f.id) > f.maxCredits)) throw new DemoError('This credit change exceeds an approved teaching load. Resolve affected assignments first.');
    event = { action: 'Course credits confirmed', detail: `${course.id}: ${course.credits} credits` };
  } else if (command.type === 'faculty') {
    const faculty = command.faculty;
    if (!state.faculty.some(f => f.id === faculty.id)) throw new DemoError('Faculty member not found.');
    if (!Number.isInteger(faculty.maxCredits) || faculty.maxCredits < 0 || faculty.maxCredits > 24) throw new DemoError('Teaching capacity must be a whole number from 0 to 24 credits.');
    if (faculty.qualified.some(id => !state.courses.some(c => c.id === id))) throw new DemoError('Unknown qualification.');
    if (assignedCredits(state, faculty.id) > faculty.maxCredits || state.assignments.some(a => a.facultyId === faculty.id && !faculty.qualified.includes(state.sections.find(s => s.id === a.sectionId)!.courseId))) throw new DemoError('Remove affected assignments before changing qualifications or reducing capacity.');
    state.faculty = state.faculty.map(f => f.id === faculty.id ? faculty : f);
    event = { action: 'Faculty updated', detail: `Qualifications and teaching capacity updated for ${faculty.name}`, facultyId: faculty.id };
  } else {
    const original = state.sections.find(s => s.id === command.section.id);
    const section = { ...command.section };
    if (original?.source && !section.overrideReason?.trim()) throw new DemoError('Provide a reason for overriding imported section information.');
    if (!state.sections.some(s => s.id === section.id)) throw new DemoError('Section not found.');
    if (!state.courses.some(c => c.id === section.courseId) || !section.meetings.length || !Number.isInteger(section.seats) || section.seats < 1 || section.seats > 500) throw new DemoError('Provide a course, at least one meeting, and 1–500 seats.');
    validatePreference({ facultyId: '', rankedCourses: [], availability: section.meetings, preferred: [], status: 'draft', updatedAt: at }, { ...state, assignments: [] });
    state.sections = state.sections.map(s => s.id === section.id ? section : s);
    const assigned = state.assignments.find(a => a.sectionId === section.id);
    if (assigned) {
      const without = { ...state, assignments: state.assignments.filter(a => a.id !== assigned.id) };
      const result = assess(without, section, state.faculty.find(f => f.id === assigned.facultyId)!);
      if (!result.eligible) throw new DemoError(`Remove the current assignment before this change: ${result.reasons.join('; ')}.`);
    }
    event = { action: 'Section updated', detail: `${section.courseId} · ${section.number} meeting information updated` };
  }
  state.audit.unshift({ ...event, id: crypto.randomUUID(), at, actor: identity.role === 'scheduler' ? 'Demo scheduler' : state.faculty.find(f => f.id === identity.facultyId)!.name });
  state.revision++;
  return state;
}
export interface DataAdapter {
  load(termId?: string): Promise<State>;
  listTerms(): Promise<Term[]>;
  execute(identity: Identity, command: Command, revision: number): Promise<State>;
  reset(): Promise<State>;
}
export class LocalAdapter implements DataAdapter {
  failNext = false;
  private termId = DEFAULT_TERM.id;
  private key(termId = this.termId) { return termId === DEFAULT_TERM.id ? STORAGE_KEY : `${STORAGE_KEY}.term.${termId}`; }
  private read(termId = this.termId): State {
    let raw: string | null;
    try { raw = localStorage.getItem(this.key(termId)); } catch { throw new DemoError('Browser storage is unavailable. Allow site storage and reload.', 'STORAGE'); }
    if (!PREPARED_CATALOGS.some(c => c.term.id === termId)) throw new DemoError('Offerings for this semester have not been prepared.');
    if (!raw) return createPreparedState(termId);
    try {
      const state = JSON.parse(raw) as State;
      if (state.version !== 1 || !Number.isInteger(state.revision) || !Array.isArray(state.faculty) || !state.faculty.length || !Array.isArray(state.courses) || !Array.isArray(state.sections) || !Array.isArray(state.assignments) || !Array.isArray(state.preferences) || !Array.isArray(state.audit)) throw new Error();
      state.term ??= { ...DEFAULT_TERM }; state.imports ??= [];
      if (state.term.id !== termId || !Array.isArray(state.imports)) throw new Error();
      if (new Set(state.sections.map(s => s.id)).size !== state.sections.length || state.sections.some(s => !state.courses.some(c => c.id === s.courseId)) || state.assignments.some(a => !state.sections.some(s => s.id === a.sectionId) || !state.faculty.some(f => f.id === a.facultyId))) throw new Error();
      for (const faculty of state.faculty) if (!state.preferences.some(p => p.facultyId === faculty.id)) state.preferences.push({ facultyId: faculty.id, rankedCourses: [], availability: [], preferred: [], status: 'draft', updatedAt: '' });
      return applyCatalogCredits(state);
    } catch { throw new DemoError('Saved planning data cannot be read. Reset this semester to restore its prepared offerings.', 'STORAGE'); }
  }
  private async delay() {
    await new Promise(resolve => setTimeout(resolve, 160));
    if (this.failNext) { this.failNext = false; throw new DemoError('Simulated connection failure. Nothing was saved. Please try again.', 'NETWORK'); }
  }
  async load(termId = this.termId) {
    await this.delay();
    const load = () => {
      const state = this.read(termId), previous = localStorage.getItem(this.key(termId));
      if (previous && JSON.stringify(state) !== previous) this.write(state);
      this.termId = termId; return state;
    };
    return navigator.locks ? navigator.locks.request(STORAGE_KEY, load) : load();
  }
  async listTerms() { return PREPARED_CATALOGS.map(c => ({ ...c.term })); }
  private write(state: State) {
    try { localStorage.setItem(this.key(state.term.id), JSON.stringify(state)); } catch { throw new DemoError('Browser storage is full or unavailable. Nothing was saved.', 'STORAGE'); }
  }
  async execute(identity: Identity, command: Command, revision: number) {
    const termId = this.termId;
    const actor = { ...identity };
    await this.delay();
    if (!navigator.locks) throw new DemoError('Open this demo at localhost in a modern browser to enable safe local approvals.');
    return navigator.locks.request(STORAGE_KEY, () => {
      const state = applyCommand(this.read(termId), actor, command, revision);
      this.write(state);
      return state;
    });
  }
  async reset() {
    if (!navigator.locks) throw new DemoError('Open this demo at localhost in a modern browser.');
    return navigator.locks.request(STORAGE_KEY, () => {
      const state = createPreparedState(this.termId);
      // Avoid revision reuse when an old review tab is still open.
      try { state.revision = this.read().revision + 1; } catch { state.revision = Date.now(); }
      this.write(state);
      return state;
    });
  }
}
export function assignmentsCsv(state: State) {
  const escape = (value: string | number) => `"${String(value).replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
  const rows: (string | number)[][] = [['Section', 'Course', 'Faculty', 'Credits', 'Meetings (America/New_York)', 'Approved (UTC)', 'Reason']];
  for (const assignment of state.assignments) {
    const section = state.sections.find(s => s.id === assignment.sectionId)!;
    rows.push([`${section.courseId}-${section.number}`, section.title ?? state.courses.find(c => c.id === section.courseId)!.name, state.faculty.find(f => f.id === assignment.facultyId)!.name, state.courses.find(c => c.id === section.courseId)!.credits, section.meetings.map(m => `${m.day} ${m.start}–${m.end}`).join('; '), assignment.approvedAt, assignment.reason]);
  }
  return rows.map(row => row.map(escape).join(',')).join('\r\n');
}
