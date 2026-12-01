import './styles.css';
import { DAYS, creditText, hasKnownCredits, type Term, type State, type Identity, type Meeting, type Preference, type Section } from './domain';
import { assess, assignedCredits, covered, minutes, recommendations } from './matching';
import { PREPARED_CATALOGS } from './prepared';
import { CREDIT_CATALOG_SOURCE } from './credits';
import { assignmentsCsv, DemoError, LocalAdapter, STORAGE_KEY, type Command } from './store';

const adapter = new LocalAdapter();
let state: State;
let terms: Term[] = [];
let assignmentSort = 'course';
const staged = new Map<string, { facultyId: string; reason: string }>();
let stagedRevision = 0;
const termName = () => e(state.term.name);
const activeSections = () => state.sections.filter(s => s.status !== 'canceled');
let identity: Identity = { role: 'scheduler', facultyId: 'FAC-001' };
let page = 'overview';
let query = '';
let sectionFilter = 'all';
let scheduleMode = 'week';
let scheduleFaculty = 'FAC-001';
let busy = false;
const app = document.querySelector<HTMLDivElement>('#app')!;
const dialog = document.querySelector<HTMLDialogElement>('#dialog')!;
const toast = document.querySelector<HTMLDivElement>('#toast')!;
let toastTimer: ReturnType<typeof setTimeout>;
const e = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const iconPaths: Record<string, string> = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  book: '<path d="M12 5c-3-2-6-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-4-1-7-1-10 1v15"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18m-13 4h2m4 0h2m-8 3h2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  refresh: '<path d="M20 10a8 8 0 1 0-2 8M20 3v7h-7"/>',
  sliders: '<path d="M4 7h7m4 0h5M4 17h11m4 0h1"/><circle cx="13" cy="7" r="2"/><circle cx="17" cy="17" r="2"/>',
  spark: '<path d="m12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3L12 3Z"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
  shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z"/><path d="m8 12 3 3 5-6"/>',
};
const icon = (name: string, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || iconPaths.grid}</svg>`;
const badge = (text: string, color = '') => `<span class="badge ${color}"><span class="dot"></span>${e(text)}</span>`;
const person = (id: string) => state.faculty.find(f => f.id === id)!;
const course = (section: Section) => state.courses.find(c => c.id === section.courseId)!;
const offeringName = (section: Section) => section.title ?? course(section).name;
function blockerText(section: Section, facultyId: string, reasons: string[]) {
  const faculty = person(facultyId), pref = state.preferences.find(p => p.facultyId === facultyId);
  const messages = reasons.map(reason => {
    if (reason === 'Course credits need confirmation') return `${section.courseId} credits are unknown. Confirm them in Course settings.`;
    if (reason === 'Not qualified for this course') return `${section.courseId} is not marked as a qualified course for ${faculty.name}. Confirm this in Faculty directory.`;
    if (reason === 'Exceeds teaching capacity') return `Teaching limit: ${faculty.maxCredits} credits; already assigned: ${assignedCredits(state, facultyId)}. Review the limit in Faculty directory.`;
    if (reason === 'Outside hard availability') {
      const missing = section.meetings.filter(m => !covered(m, pref?.availability ?? []));
      return `Hard availability does not cover ${missing.map(m => `${m.day} ${m.start}–${m.end}${m.componentName ? ` (${m.componentName})` : ''}`).join('; ')}. Check the enabled days and hours in the professor's preferences.`;
    }
    return reason;
  });
  if (!faculty.maxCredits && !reasons.includes('Exceeds teaching capacity')) messages.push('Teaching limit is 0 credits. Confirm a teaching limit in Faculty directory before assigning a course.');
  return messages;
}
function preferenceSummary(section: Section, candidates: ReturnType<typeof recommendations>) {
  const relevant = candidates.filter(c => state.preferences.some(p => p.facultyId === c.faculty.id && p.rankedCourses.includes(section.courseId)) || section.sourceInstructor?.split(';').some(name => name.trim() === c.faculty.name));
  return relevant.map(c => `<div class="eligibility-summary"><strong>${e(c.faculty.name)} · ${c.eligible ? 'Eligible' : 'Needs review'}</strong><small class="cell-sub">Preferences: ${state.preferences.find(p => p.facultyId === c.faculty.id)?.status === 'submitted' ? 'Submitted' : 'Draft saved (usable for matching)'}</small>${!c.eligible ? `<ul>${blockerText(section, c.faculty.id, c.reasons).map(reason => `<li>${e(reason)}</li>`).join('')}</ul>${!hasKnownCredits(course(section)) ? '<button class="text-button" data-page="courses">Confirm course credits</button>' : ''}<button class="text-button" data-faculty="${e(c.faculty.id)}">Review faculty settings for ${e(c.faculty.name)}</button>` : ''}<button class="text-button" data-preferences="${e(c.faculty.id)}">Review preferences for ${e(c.faculty.name)}</button></div>`).join('');
}
const meetingText = (section: Section) => {
  if (!section.meetings.length) return 'Arranged / time not supplied';
  if (section.components) return section.components.map(c => {
    const meetings = section.meetings.filter(m => m.componentId === c.id);
    return `${c.name}: ${meetings.length ? meetings.map(m => m.day).join('/') + ' ' + meetings[0].start + '–' + meetings[0].end : 'Arranged / time not supplied'}${c.room ? ' · ' + c.room : ''}`;
  }).join('; ');
  return section.meetings.map(m => `${m.day} ${m.start}–${m.end}`).join(', ');
};
const empty = (title: string, detail: string) => `<div class="empty">${icon('book')}<h3>${e(title)}</h3><p>${e(detail)}</p></div>`;
function notify(message: string, error = false) { clearTimeout(toastTimer); toast.textContent = message; toast.className = `show ${error ? 'error' : ''}`; toastTimer = setTimeout(() => toast.className = '', 6500); }
function titleBlock(eyebrow: string, title: string, subtitle: string, action = '') { return `<div class="page-heading"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`; }
function metric(label: string, value: string | number, detail: string, glyph: string, color = '') { return `<div class="metric"><div class="metric-label">${label}${icon(glyph, color)}</div><div class="metric-value">${value}</div><div class="metric-detail">${detail}</div></div>`; }
function shell() {
  // Resetting or switching prepared catalogs may change the available roster.
  if (!state.faculty.some(f => f.id === identity.facultyId)) identity.facultyId = state.faculty[0].id;
  if (!state.faculty.some(f => f.id === scheduleFaculty)) scheduleFaculty = state.faculty[0].id;
  const scheduler = identity.role === 'scheduler';
  const nav = [['overview', 'grid', 'Overview'], ['sections', 'book', 'Course sections'], ...(scheduler ? [['faculty', 'users', 'Faculty directory'], ['courses', 'book', 'Course settings']] : [['preferences', 'sliders', 'My preferences']]), ['schedule', 'calendar', scheduler ? 'Teaching schedules' : 'My schedule'], ['history', 'clock', 'Activity & history']];
  const name = scheduler ? 'Department scheduler' : person(identity.facultyId).name;
  app.innerHTML = `<aside class="sidebar"><a class="brand" href="#overview" aria-label="FacultyPlan home"><span class="brand-icon">${icon('book')}</span><span>Faculty<span class="brand-light">Plan</span><small>PROFESSOR SCHEDULER</small></span></a><div class="workspace"><span class="workspace-symbol">N</span><div>University of Kentucky<small>Computer Science</small></div></div><div class="nav-label">WORKSPACE</div><nav aria-label="Main navigation">${nav.map(([id, glyph, label]) => `<button class="nav-item ${page === id ? 'active' : ''}" data-page="${id}" ${page === id ? 'aria-current="page"' : ''}>${icon(glyph)}${label}${id === 'sections' ? `<span class="nav-count">${activeSections().length}</span>` : ''}</button>`).join('')}</nav><div class="sidebar-bottom"><div class="term-card"><span class="dot"></span> ${termName()}<small>Planning in progress</small></div><button class="nav-item" data-action="guide">${icon('spark')} Demo walkthrough</button><div class="sidebar-note">Prepared UK offerings.<br>Ready when you open the semester.</div></div></aside>
  <div class="workspace-main"><header class="topbar"><div class="breadcrumb">Workspace <span>/</span> <strong>${nav.find(n => n[0] === page)?.[2] ?? 'Overview'}</strong></div><div class="identity-controls"><label class="sr-only" for="term-select">Semester</label><select id="term-select" aria-label="Semester">${terms.map(t => `<option value="${e(t.id)}" ${t.id === state.term.id ? 'selected' : ''}>${e(t.name)}</option>`).join('')}</select><label class="sr-only" for="role">Demo role</label><select id="role" aria-label="Demo role"><option value="scheduler" ${scheduler ? 'selected' : ''}>Scheduler view</option><option value="faculty" ${!scheduler ? 'selected' : ''}>Professor view</option></select>${!scheduler ? `<label class="sr-only" for="faculty-identity">Demo professor</label><select id="faculty-identity" aria-label="Demo professor">${state.faculty.map(f => `<option value="${f.id}" ${f.id === identity.facultyId ? 'selected' : ''}>${e(f.name)}</option>`).join('')}</select>` : ''}<span class="avatar small" title="${e(name)}">${scheduler ? 'DS' : person(identity.facultyId).initials}</span></div></header>
  <div class="prototype-bar"><span><span class="dot"></span> Local prototype · UK offerings <span class="prototype-detail">· Saved in this browser · Demo identity</span></span><button data-action="reset">${icon('refresh')} Reset planning</button></div><main id="main" tabindex="-1">${content()}</main><footer><span>FacultyPlan <span class="footer-sep">/</span> Computer Science · ${termName()}</span><span>Meeting times: America/New_York</span></footer></div>`;
  bind();

}
function content(): string {
  if (page === 'courses' && identity.role === 'scheduler') return coursesPage();
  if (page === 'overview') return overview();
  if (page === 'sections') return sectionsPage();
  if (page === 'preferences') return preferencesPage();
  if (page === 'faculty') return facultyPage();
  if (page === 'schedule') return schedulePage();
  return historyPage();
}
function overview() {
  const scheduler = identity.role === 'scheduler';
  const submitted = state.preferences.filter(p => p.status === 'submitted').length;
  const approved = state.assignments.length;
  const assignmentWarnings = state.assignments.flatMap(a => {
    const section = state.sections.find(s => s.id === a.sectionId)!;
    const result = assess({ ...state, assignments: state.assignments.filter(other => other.id !== a.id) }, section, person(a.facultyId));
    return result.eligible ? [] : [`${section.courseId} ${section.number} — ${person(a.facultyId).name}: ${result.reasons.join('; ')}`];
  });
  const open = activeSections().filter(s => !state.assignments.some(a => a.sectionId === s.id));
  if (!scheduler) {
    const f = person(identity.facultyId), pref = state.preferences.find(p => p.facultyId === f.id)!;
    const eligible = open.filter(s => assess(state, s, f).eligible);
    const own = state.assignments.filter(a => a.facultyId === f.id);
    return titleBlock('YOUR TEACHING, AT A GLANCE', `Welcome, ${e(f.name.split(' ')[0])}.`, `Let’s shape a semester that works for you. Here’s your ${termName()} plan.`, `<button class="button primary" data-page="preferences">Edit preferences ${icon('arrow')}</button>`) +
      `<div class="metrics">${metric('Preference status', pref.status === 'submitted' ? 'Submitted' : 'Draft', 'Update your preferences anytime', 'check')}${metric('Assigned credits', `${assignedCredits(state, f.id)} <span>/ ${f.maxCredits}</span>`, 'Your approved teaching load', 'book')}${metric('Eligible sections', eligible.length, 'Based on your current availability', 'spark')}${metric('Approved sections', own.length, 'Ready to view in your schedule', 'calendar')}</div>
      <div class="dashboard-columns"><section class="panel"><div class="panel-heading"><div><h2>Your approved assignments</h2><p>Confirmed by the department scheduler.</p></div><button class="text-button" data-page="schedule">View schedule ${icon('arrow')}</button></div>${own.length ? sectionTable(own.map(a => state.sections.find(s => s.id === a.sectionId)!), false) : empty('Your schedule is taking shape', 'Submit your preferences so the scheduler can review your matches.')}</section><aside class="panel next-step"><span class="feature-icon">${icon('sliders')}</span><div class="eyebrow">YOUR NEXT STEP</div><h2>Make your preferences count.</h2><p>Rank courses you enjoy teaching and tell us when you’re available. Hard availability is always respected.</p><button class="button primary" data-page="preferences">Review my preferences ${icon('arrow')}</button><div class="tip">${icon('shield')} Preferences guide recommendations. The scheduler makes the final assignment.</div></aside></div>
      <section class="panel"><div class="panel-heading"><div><h2>Explore your matches</h2><p>Eligible, unassigned sections you could teach.</p></div><button class="text-button" data-page="sections">Browse all ${icon('arrow')}</button></div><div class="course-cards">${eligible.slice(0, 3).map(s => `<article class="course-card"><div>${badge(s.courseId, 'blue')}<span class="muted">Section ${s.number}</span></div><h3>${e(offeringName(s))}</h3><p>${e(meetingText(s))}</p><small>${e(assess(state, s, f).explanation.join(' · '))}</small></article>`).join('') || empty('No eligible matches', 'Review your availability or ask the scheduler about your qualifications.')}</div></section>`;
  }
  const pct = (activeSections().length ? Math.round(approved / activeSections().length * 100) : 0);
  return titleBlock('DEPARTMENT OVERVIEW', 'A clear view of the semester.', `Review preferences, find the right fit, and build your ${termName()} teaching plan.`, `<button class="button" data-action="export">${icon('download')} Export assignments</button>`) +
    `${assignmentWarnings.length ? `<div class="form-error" role="alert"><strong>Approved assignments need review after data changes.</strong><ul>${assignmentWarnings.map(message => `<li>${e(message)}</li>`).join('')}</ul><p>Existing assignments were kept. Use Manage to resolve affected assignments.</p></div>` : ''}<div class="info-banner">${state.sections.length} offerings are preloaded for ${termName()}. Source instructor names are reference information. Catalog credit hours are preloaded. Confirm faculty qualifications/teaching limits and any remaining credit values before approving assignments.</div><div class="metrics">${metric('Course sections', activeSections().length, `${state.courses.length} courses · prepared offerings`, 'book')}${metric('Faculty members', state.faculty.length, 'Computer Science department', 'users')}${metric('Preferences submitted', `${submitted} <span>/ ${state.faculty.length}</span>`, `${state.faculty.length - submitted} faculty still in draft`, 'sliders')}${metric('Assignments approved', `${approved} <span>/ ${activeSections().length}</span>`, `${activeSections().length - approved} sections awaiting assignment`, 'check', 'green')}</div>
    <div class="dashboard-columns"><section class="progress-panel"><div><div class="eyebrow">SEMESTER READINESS</div><h2>A good plan starts with the right people.</h2><p>Match faculty strengths with course needs, one thoughtful assignment at a time.</p><button class="button primary" data-page="sections">Review recommendations ${icon('arrow')}</button></div><div class="progress-ring" style="--progress:${pct}%"><div><strong>${pct}<span>%</span></strong><small>assigned</small></div></div><div class="progress-caption"><span><span class="dot"></span> ${approved} approved</span><span>${activeSections().length - approved} to go</span></div></section><aside class="panel attention"><div class="panel-heading"><h2>Needs your attention</h2>${badge('3 items', 'amber')}</div><button data-page="sections"><span class="attention-icon blue">${icon('spark')}</span><span><strong>${open.length} sections to assign</strong><small>Review eligible faculty and approve</small></span>${icon('arrow')}</button><button data-page="faculty"><span class="attention-icon amber">${icon('clock')}</span><span><strong>${state.faculty.length - submitted} drafts in progress</strong><small>Check faculty submission status</small></span>${icon('arrow')}</button><button data-page="courses"><span class="attention-icon lilac">${icon('book')}</span><span><strong>${state.courses.filter(c => !hasKnownCredits(c)).length} courses need credit confirmation</strong><small>Real offerings are already loaded</small></span></button></aside></div>
    <section class="panel"><div class="panel-heading"><div><h2>Ready for your review</h2><p>Offerings are preloaded. Compare sections and approve assignments inline.</p></div><button class="text-button" data-page="sections">View all sections ${icon('arrow')}</button></div>${assignmentGrid()}</section>
    <div class="bottom-note">${icon('shield')} Every approval checks qualifications, availability, schedule conflicts, and teaching capacity.</div>`;
}
function sectionTable(sections: Section[], scheduler: boolean) {
  if (!sections.length) return empty('No sections found', 'Try another search or filter.');
  return `<div class="table-scroll"><table><thead><tr><th scope="col">Course / section</th><th scope="col">Meeting times</th><th scope="col">${scheduler ? 'Faculty match' : 'Eligibility'}</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Action</span></th></tr></thead><tbody>${sections.map(s => {
    const assignment = state.assignments.find(a => a.sectionId === s.id);
    const eligible = scheduler ? recommendations(state, s.id).filter(c => c.eligible) : [];
    const own = assess(state, s, person(identity.facultyId));
    return `<tr><td><strong>${e(s.courseId)} <span class="section-number">· ${s.number}</span></strong><span class="cell-sub">${e(offeringName(s))}</span></td><td><span class="meeting">${e(meetingText(s))}</span><span class="cell-sub">${creditText(course(s))} · ${s.seats} seats</span></td><td>${assignment ? `<div class="person-cell"><span class="avatar tiny">${person(assignment.facultyId).initials}</span>${e(person(assignment.facultyId).name)}</div>` : scheduler ? eligible.length ? `<span class="match-label">${icon('spark')} ${eligible.length} eligible faculty</span><span class="cell-sub">Top match: ${e(eligible[0].faculty.name)}</span>` : '<span class="muted">No eligible match</span>' : own.eligible ? '<span class="match-label">Eligible for you</span>' : `<span class="muted">${e(own.reasons[0])}</span>`}</td><td>${badge(assignment ? 'Approved' : 'Unassigned', assignment ? 'green' : 'amber')}</td><td>${scheduler ? `<button class="button compact ${assignment ? '' : 'soft'}" data-review="${s.id}">${assignment ? 'Manage' : 'Review'} ${icon('arrow')}</button>` : `<button class="text-button" data-review="${s.id}">Details</button>`}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function assignmentGrid() {
  const filtered = activeSections().filter(s => {
    const assigned = state.assignments.find(a => a.sectionId === s.id);
    const text = `${s.courseId} ${s.number} ${offeringName(s)} ${s.room} ${assigned ? person(assigned.facultyId).name : ''}`;
    return text.toLowerCase().includes(query.toLowerCase()) && (sectionFilter === 'all' || sectionFilter === 'approved' && !!assigned || sectionFilter === 'unassigned' && !assigned);
  }).sort((a, b) => assignmentSort === 'time' ? (a.meetings[0]?.start ?? '99').localeCompare(b.meetings[0]?.start ?? '99') || a.courseId.localeCompare(b.courseId) : a.courseId.localeCompare(b.courseId, undefined, { numeric: true }) || a.number.localeCompare(b.number, undefined, { numeric: true }));
  return `<div class="table-toolbar"><label class="search-input"><span class="sr-only">Search sections</span><input id="section-search" placeholder="Search course, room, or assigned faculty" value="${e(query)}"></label><label><span class="sr-only">Section status</span><select id="section-filter"><option value="all">All sections</option><option value="unassigned" ${sectionFilter === 'unassigned' ? 'selected' : ''}>Unassigned</option><option value="approved" ${sectionFilter === 'approved' ? 'selected' : ''}>Approved</option></select></label><label><span class="sr-only">Sort sections</span><select id="assignment-sort"><option value="course">Sort by course</option><option value="time" ${assignmentSort === 'time' ? 'selected' : ''}>Sort by start time</option></select></label><span>${filtered.length} sections · ${staged.size} pending</span></div><div class="form-error" role="alert" id="grid-error" hidden></div><div class="table-scroll assignment-scroll"><table class="assignment-grid"><caption>Teaching assignments for ${termName()}. Choose professors inline, then save pending approvals together.</caption><thead><tr><th>Course / section</th><th>Meetings / room</th><th>Professor / recommendation</th><th>Decision note</th><th>Status / details</th></tr></thead><tbody>${filtered.map(s => {
    const assignment = state.assignments.find(a => a.sectionId === s.id), candidates = recommendations(state, s.id), eligible = candidates.filter(c => c.eligible), selection = staged.get(s.id);
    return `<tr><td><strong>${e(s.courseId)} · ${e(s.number)}</strong><span class="cell-sub">${e(offeringName(s))}</span><small>${creditText(course(s))} · ${s.seats} seats</small></td><td>${e(meetingText(s) || 'Time not set')}<span class="cell-sub">${e(s.room || 'Room not set')}</span>${s.overrideReason ? badge('Local override', 'amber') : ''}</td><td>${assignment ? e(person(assignment.facultyId).name) : `<label><span class="sr-only">Assign ${e(s.courseId)} ${e(s.number)}</span><select aria-label="Assign ${e(s.courseId)} ${e(s.number)}" data-inline-section="${e(s.id)}" ${!eligible.length ? 'disabled' : ''}><option value="">${eligible.length ? 'Choose professor' : 'No eligible match'}</option>${eligible.map((c, i) => `<option value="${e(c.faculty.id)}" ${selection?.facultyId === c.faculty.id ? 'selected' : ''}>${i + 1}. ${e(c.faculty.name)}</option>`).join('')}</select></label>${eligible.length ? `<small class="cell-sub">Recommended: ${e(eligible[0].faculty.name)}</small>` : ''}`}${s.sourceInstructor ? `<small class="cell-sub">Source: ${e(s.sourceInstructor)} (reference)</small>` : ''}${!assignment ? preferenceSummary(s, candidates) : ''}</td><td>${assignment ? e(assignment.reason || '—') : `<label><span class="sr-only">Decision note for ${e(s.courseId)} ${e(s.number)}</span><input aria-label="Decision note for ${e(s.courseId)} ${e(s.number)}" data-inline-note="${e(s.id)}" maxlength="500" value="${e(selection?.reason || '')}" placeholder="Required for lower-ranked choice" ${!selection ? 'disabled' : ''}></label>`}</td><td>${badge(assignment ? 'Approved' : selection ? 'Pending approval' : s.status === 'unscheduled' ? 'Time not set' : 'Unassigned', assignment ? 'green' : 'amber')}<details data-explain-section="${e(s.id)}"><summary>Match explanations</summary><div></div></details>${assignment || s.overrideReason ? `<button class="text-button" data-review="${e(s.id)}">Manage</button>` : ''}</td></tr>`;
  }).join('') || '<tr><td colspan="5">No sections found. Adjust the search or status filter.</td></tr>'}</tbody></table></div><div class="grid-actions"><p>Approvals are checked together for overlapping times and teaching capacity.</p><button class="button" id="discard-approvals" ${!staged.size ? 'disabled' : ''}>Discard pending</button><button class="button primary" id="save-approvals" ${!staged.size ? 'disabled' : ''}>Save ${staged.size} pending approvals</button></div>`;
}
function sectionsPage() {
  const scheduler = identity.role === 'scheduler';
  const filtered = activeSections().filter(s => {
    const assigned = state.assignments.some(a => a.sectionId === s.id);
    return `${s.courseId} ${s.number} ${offeringName(s)}`.toLowerCase().includes(query.toLowerCase()) && (sectionFilter === 'all' || sectionFilter === 'approved' && assigned || sectionFilter === 'unassigned' && !assigned || sectionFilter === 'eligible' && assess(state, s, person(identity.facultyId)).eligible || sectionFilter === 'no-match' && !assigned && !recommendations(state, s.id).some(c => c.eligible));
  });
  return titleBlock('COURSE CATALOG', 'Find the right fit.', 'Browse fixed-time sections and review eligibility for the upcoming semester.', scheduler ? `<button class="button" data-action="export">${icon('download')} Export assignments</button>` : '') + `<section class="panel"><div class="table-toolbar"><div class="search-input">${icon('search')}<input id="section-search" aria-label="Search sections" placeholder="Search courses or sections…" value="${e(query)}"></div><label class="sr-only" for="section-filter">Section status</label><select id="section-filter"><option value="all">All sections</option><option value="unassigned" ${sectionFilter === 'unassigned' ? 'selected' : ''}>Unassigned</option><option value="approved" ${sectionFilter === 'approved' ? 'selected' : ''}>Approved</option>${scheduler ? `<option value="no-match" ${sectionFilter === 'no-match' ? 'selected' : ''}>No eligible match</option>` : `<option value="eligible" ${sectionFilter === 'eligible' ? 'selected' : ''}>Eligible for me</option>`}</select><span class="muted result-count">${filtered.length} sections</span></div>${sectionTable(filtered, scheduler)}</section>`;
}
function coursesPage() {
  const catalog = PREPARED_CATALOGS.find(c => c.term.id === state.term.id)!;
  return titleBlock('PREPARED SEMESTER DATA', 'Course settings.', 'Catalog credit hours are built in. Variable-credit courses use the listed maximum.') + `<section class="panel"><div class="panel-heading"><div><h2>${state.courses.length} courses · ${state.sections.length} sections</h2><p>Offerings: ${e(catalog.source.file)} · ${e(catalog.source.sheet)} · ${catalog.source.rows} source rows. Credits: ${e(CREDIT_CATALOG_SOURCE.catalog)}, supplied by you.</p></div></div><div class="table-scroll"><table><caption>Review the credit hours used for teaching-load calculations. Variable-credit courses use the maximum shown.</caption><thead><tr><th>Course</th><th>Title</th><th>Teaching-load credits</th><th>Credit details</th></tr></thead><tbody>${state.courses.map(c => `<tr><td><strong>${e(c.id)}</strong></td><td>${e(c.name)}</td><td>${badge(creditText(c), hasKnownCredits(c) ? 'green' : 'amber')}</td><td>${c.creditRule ? `<span class="catalog-credit">Catalog (${e(c.creditRule.label)})${c.creditRule.min !== c.creditRule.max ? '<small class="cell-sub">Maximum used for teaching load</small>' : ''}</span>` : `<form class="course-credit-form" data-course-credit="${e(c.id)}"><label><span class="sr-only">Confirmed credits for ${e(c.id)}</span><input name="credits" aria-label="Confirmed credits for ${e(c.id)}" type="number" min="0.5" max="24" step="0.5" value="${c.credits || ''}" required></label><button class="button compact" type="submit">Confirm ${e(c.id)}</button></form>`}</td></tr>`).join('')}</tbody></table></div></section>`;
}
function timeRows(name: string, windows: Meeting[]) {
  return DAYS.map(day => {
    const window = windows.find(w => w.day === day);
    return `<div class="time-row"><label class="day-check"><input type="checkbox" name="${name}-${day}-enabled" ${window ? 'checked' : ''}>${day}</label><label><span class="sr-only">${name} ${day} start</span><input type="time" name="${name}-${day}-start" value="${window?.start ?? '09:00'}" required></label><span class="muted">to</span><label><span class="sr-only">${name} ${day} end</span><input type="time" name="${name}-${day}-end" value="${window?.end ?? '17:00'}" required></label></div>`;
  }).join('');
}
function preferencesPage() {
  const f = person(identity.facultyId), pref = state.preferences.find(p => p.facultyId === f.id)!;
  return titleBlock('FACULTY PREFERENCES', 'Your semester, your preferences.', 'Tell us what you’d like to teach and when you’re available. All times are America/New_York.', badge(pref.status === 'submitted' ? 'Submitted' : 'Draft', pref.status === 'submitted' ? 'green' : 'amber')) +
    `<form id="preferences-form"><div class="form-error" role="alert" hidden></div><section class="panel preference-ranking"><div class="panel-heading"><div><h2>01 <span>Rank your preferred courses</span></h2><p>First choice has the highest priority. Unranked courses remain eligible when qualified.</p></div></div><div class="rank-grid">${Array.from({ length: 5 }, (_, i) => `<label><span class="field-label">${i + 1}${['st', 'nd', 'rd'][i] ?? 'th'} choice</span><select name="rank-${i}"><option value="">No preference</option>${state.courses.map(c => `<option value="${c.id}" ${pref.rankedCourses[i] === c.id ? 'selected' : ''}>${c.id} · ${e(c.name)}</option>`).join('')}</select></label>`).join('')}</div></section>
    <div class="dashboard-columns equal"><section class="panel time-panel"><div class="panel-heading"><div><h2>02 <span>Hard availability</span></h2><p>You can only be assigned within these hours.</p></div>${badge('Required', 'blue')}</div>${timeRows('available', pref.availability)}</section><section class="panel time-panel"><div class="panel-heading"><div><h2>03 <span>Preferred hours</span></h2><p>We’ll favor these days and windows when ranking matches.</p></div>${badge('Optional')}</div>${timeRows('preferred', pref.preferred)}</section></div>
    <div class="form-bottom"><p>${icon('shield')} Your scheduler manages qualifications and your ${f.maxCredits > 0 ? f.maxCredits + '-credit teaching limit' : 'teaching limit, which needs confirmation'}.</p><div><button class="button" type="submit" name="intent" value="draft">Save draft</button><button class="button primary" type="submit" name="intent" value="submitted">Submit preferences ${icon('arrow')}</button></div></div></form>`;
}
function facultyPage() {
  return titleBlock('FACULTY DIRECTORY', 'People behind the plan.', 'Confirm course qualifications and semester teaching limits. Source instructor names do not establish either; limits start at zero until confirmed.') + `<section class="panel"><div class="panel-heading"><h2>Faculty members <span class="count-pill">${state.faculty.length}</span></h2>${badge(`${state.preferences.filter(p => p.status === 'submitted').length} submitted`, 'green')}</div><div class="table-scroll"><table><thead><tr><th>Faculty</th><th>Qualified courses</th><th>Teaching load</th><th>Preferences</th><th><span class="sr-only">Action</span></th></tr></thead><tbody>${state.faculty.map(f => {
    const credits = assignedCredits(state, f.id), pref = state.preferences.find(p => p.facultyId === f.id)!;
    return `<tr><td><div class="person-cell"><span class="avatar">${f.initials}</span><div><strong>${e(f.name)}</strong><span class="cell-sub">${f.title}</span></div></div></td><td><div class="qualification-tags">${f.qualified.map(c => `<span>${c}</span>`).join('') || '<span>None</span>'}</div></td><td><strong>${credits} / ${f.maxCredits}</strong> <span class="muted">credits</span><div class="mini-progress"><span style="width:${f.maxCredits ? credits / f.maxCredits * 100 : 0}%"></span></div></td><td>${badge(pref.status === 'submitted' ? 'Submitted' : 'Draft', pref.status === 'submitted' ? 'green' : 'amber')}</td><td><button class="button compact" data-faculty="${f.id}">Manage</button><button class="text-button" data-preferences="${e(f.id)}">Review preferences for ${e(f.name)}</button></td></tr>`;
  }).join('')}</tbody></table></div></section>`;
}
function schedulePage() {
  const id = identity.role === 'faculty' ? identity.facultyId : scheduleFaculty;
  const sections = state.assignments.filter(a => a.facultyId === id).map(a => state.sections.find(s => s.id === a.sectionId)!);
  const meetings = sections.flatMap(s => s.meetings);
  const startHour = Math.min(7, ...meetings.map(m => Math.floor(minutes(m.start) / 60)));
  const endHour = Math.max(19, ...meetings.map(m => Math.ceil(minutes(m.end) / 60)));
  const hours = endHour - startHour;
  return titleBlock('APPROVED TEACHING PLAN', 'A week in view.', `Recurring meeting times for ${termName()}. Only approved assignments appear here.`) +
    `<section class="panel"><div class="table-toolbar">${identity.role === 'scheduler' ? `<label class="sr-only" for="schedule-faculty">Schedule for faculty</label><select id="schedule-faculty">${state.faculty.map(f => `<option value="${f.id}" ${f.id === id ? 'selected' : ''}>${e(f.name)}</option>`).join('')}</select>` : `<h2>${e(person(id).name)}</h2>`}<span class="muted">${assignedCredits(state, id)} / ${person(id).maxCredits} credits</span><div class="segmented"><button data-schedule-mode="week" aria-pressed="${scheduleMode === 'week'}">Week</button><button data-schedule-mode="list" aria-pressed="${scheduleMode === 'list'}">List</button></div></div>${!sections.length ? empty('No approved assignments yet', 'Approved sections will appear here after scheduler review.') : scheduleMode === 'list' ? sectionTable(sections, identity.role === 'scheduler') : `<div class="calendar-scroll"><div class="calendar-head"><span>ET</span>${DAYS.map(day => `<strong>${day}</strong>`).join('')}</div><div class="calendar-body" style="height:${hours * 56}px"><div class="hour-labels" style="grid-template-rows:repeat(${hours},56px)">${Array.from({ length: hours }, (_, i) => `<span>${String(i + startHour).padStart(2, '0')}:00</span>`).join('')}</div>${DAYS.map(day => `<div class="calendar-day" role="group" aria-label="${day}">${sections.flatMap((s, i) => s.meetings.filter(m => m.day === day).map(m => `<button class="calendar-event color-${i % 3}" style="top:${(minutes(m.start) - startHour * 60) / 60 * 56}px;height:${Math.max((minutes(m.end) - minutes(m.start)) / 60 * 56, 43)}px" data-review="${s.id}" aria-label="${e(s.courseId)} section ${s.number}, ${day} ${m.start} to ${m.end}"><strong>${s.courseId} · ${s.number}</strong><span>${m.start}–${m.end}</span></button>`)).join('')}</div>`).join('')}</div></div>`}</section><p class="muted schedule-note">The list view provides a compact, accessible alternative to the weekly calendar.</p>`;
}
function historyPage() {
  const events = state.audit.filter(a => identity.role === 'scheduler' || a.facultyId === identity.facultyId);
  return titleBlock('ACTIVITY & HISTORY', 'Every decision, accounted for.', 'Review preference changes, approvals, removals, and the reasons behind them. Timestamps shown in UTC.') + `<section class="panel"><div class="panel-heading"><h2>Activity log</h2>${badge(`${events.length} events`)}</div>${events.length ? `<ol class="timeline">${events.map(a => `<li><span class="timeline-icon">${icon(a.action.includes('removed') ? 'refresh' : 'check')}</span><div><strong>${e(a.action)}</strong><p>${e(a.detail)}</p><small>${e(a.actor)} · <time datetime="${a.at}">${e(new Date(a.at).toLocaleString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }))} UTC</time></small></div></li>`).join('')}</ol>` : empty('No activity yet', 'Your preference submissions and assignment decisions will appear here.')}</section>`;
}
function navigate(target: string) { page = target; query = ''; sectionFilter = 'all'; shell(); document.querySelector<HTMLElement>('#main')?.focus({ preventScroll: true }); window.scrollTo(0, 0); }
function modal(title: string, body: string) {
  dialog.innerHTML = `<div class="dialog-header"><div class="eyebrow">${termName()} · COMPUTER SCIENCE</div><button class="close-dialog" aria-label="Close dialog">×</button><h2 id="dialog-title">${title}</h2></div><div class="dialog-body">${body}</div>`;
  dialog.querySelector('.close-dialog')!.addEventListener('click', () => dialog.close());
  if (!dialog.open) dialog.showModal();
}
function reviewPreferences(facultyId: string) {
  if (identity.role !== 'scheduler') return;
  const faculty = person(facultyId), pref = state.preferences.find(p => p.facultyId === facultyId)!;
  const windows = (items: Meeting[]) => items.length ? items.map(m => `${m.day} ${m.start}–${m.end}`).join('; ') : 'None saved';
  const sections = activeSections().filter(s => pref.rankedCourses.includes(s.courseId) || s.sourceInstructor?.split(';').some(name => name.trim() === faculty.name));
  modal(`Preferences for ${e(faculty.name)}`, `<div class="info-banner">Preferences guide matching. Approve a teaching assignment for an eligible section below; preferences do not have a separate approval step.</div><dl class="preference-review"><dt>Status</dt><dd>${pref.status === 'submitted' ? 'Submitted' : 'Draft saved — usable for matching'}</dd><dt>Ranked courses</dt><dd>${pref.rankedCourses.map((id, index) => `${index + 1}. ${e(id)}`).join('; ') || 'None saved'}</dd><dt>Hard availability</dt><dd>${e(windows(pref.availability))}</dd><dt>Preferred hours</dt><dd>${e(windows(pref.preferred))}</dd><dt>Teaching limit</dt><dd>${faculty.maxCredits} credits</dd><dt>Confirmed qualifications</dt><dd>${faculty.qualified.map(e).join(', ') || 'None confirmed'}</dd></dl><h3>Ranked courses and source-listed offerings</h3><p class="muted">Source listings are reference information, not additional course preferences.</p>${sections.length ? `<div class="table-scroll"><table><thead><tr><th>Section</th><th>Assignment eligibility</th><th>Review</th></tr></thead><tbody>${sections.map(section => {
    const result = assess(state, section, faculty);
    return `<tr><td><strong>${e(section.courseId)} · ${e(section.number)}</strong><p>${e(meetingText(section))}</p></td><td>${result.eligible ? badge('Eligible', 'green') : `<ul>${blockerText(section, facultyId, result.reasons).map(reason => `<li>${e(reason)}</li>`).join('')}</ul>`}</td><td><button class="button compact" data-preference-section="${e(section.id)}">Review assignment for ${e(section.courseId)} ${e(section.number)}</button></td></tr>`;
  }).join('')}</tbody></table></div>` : '<p>No offerings match the ranked courses or source listings.</p>'}<div class="dialog-actions"><button class="button" id="preference-course-settings">Review course credits</button><button class="button" id="preference-faculty-settings">Review faculty settings</button></div>`);
  dialog.querySelector('#preference-course-settings')!.addEventListener('click', () => { dialog.close(); navigate('courses'); });
  dialog.querySelector('#preference-faculty-settings')!.addEventListener('click', () => editFaculty(facultyId));
  dialog.querySelectorAll<HTMLButtonElement>('[data-preference-section]').forEach(button => button.onclick = () => review(button.dataset.preferenceSection!));
}
function review(sectionId: string) {
  const section = state.sections.find(s => s.id === sectionId);
  if (!section) return;
  const assignment = state.assignments.find(a => a.sectionId === sectionId);
  const summary = `<p class="dialog-subtitle">${e(offeringName(section))}<br><span>${e(meetingText(section))} · ${creditText(course(section))} · ${e(section.room)}</span></p>`;
  if (identity.role === 'faculty') {
    const candidate = assess(state, section, person(identity.facultyId));
    modal(`${section.courseId} · Section ${section.number}`, summary + (assignment ? `<div class="info-banner">${badge('Approved', 'green')} Assigned to ${e(person(assignment.facultyId).name)}.</div>` : `<div class="info-banner">${badge(candidate.eligible ? 'Eligible for you' : 'Not eligible', candidate.eligible ? 'green' : 'amber')}</div><ul class="explanation-list">${(candidate.eligible ? candidate.explanation : candidate.reasons).map(r => `<li>${e(r)}</li>`).join('')}</ul>`) + '<p class="muted">Recommendations do not reserve a section. Your scheduler approves assignments.</p>');
    return;
  }
  const editButton = `<button class="text-button edit-section" data-edit-section="${section.id}">${section.components ? 'View meeting information' : 'Edit section information'}</button>`;
  if (assignment) {
    modal(`${section.courseId} · Section ${section.number}`, summary + `<div class="info-banner">${badge('Approved', 'green')} ${e(person(assignment.facultyId).name)}</div><form id="remove-form"><div class="form-error" role="alert" hidden></div><label class="field-label" for="remove-reason">Reason for removing this assignment</label><textarea id="remove-reason" name="reason" required maxlength="500" placeholder="Explain why this assignment needs to change…"></textarea><div class="dialog-actions">${editButton}<button class="button danger" type="submit">Remove assignment</button></div></form>`);
    const revision = state.revision;
    dialog.querySelector<HTMLFormElement>('#remove-form')!.onsubmit = async event => { event.preventDefault(); await save({ type: 'remove', assignmentId: assignment.id, reason: String(new FormData(event.currentTarget as HTMLFormElement).get('reason')) }, revision, 'Assignment removed.', true); };
  } else {
    const ranked = recommendations(state, sectionId), eligible = ranked.filter(c => c.eligible), excluded = ranked.filter(c => !c.eligible);
    modal(`${section.courseId} · Section ${section.number}`, summary + `<div class="recommendation-note">${icon('spark')} Ranked by course choice, preferred hours, teaching load, then faculty ID.</div><form id="approve-form"><div class="form-error" role="alert" hidden></div>${eligible.length ? `<fieldset class="candidates"><legend>${eligible.length} eligible candidates</legend>${eligible.map((c, i) => `<label class="candidate"><input type="radio" name="candidate" value="${c.faculty.id}" ${i === 0 ? 'checked' : ''}><span class="avatar">${c.faculty.initials}</span><span class="candidate-detail"><strong>${e(c.faculty.name)} ${i === 0 ? '<span class="top-match">Top match</span>' : ''}</strong><span>${c.explanation.map(text => `<small>${e(text)}</small>`).join('')}</span>${state.preferences.find(p => p.facultyId === c.faculty.id)?.status === 'draft' ? '<small class="draft-note">Preferences currently saved as draft</small>' : ''}</span><span class="candidate-rank">#${i + 1}</span></label>`).join('')}</fieldset><label class="field-label" for="approval-reason">Decision note <span class="muted">— required for a lower-ranked candidate</span></label><textarea id="approval-reason" name="reason" maxlength="500" placeholder="Optional context for this assignment…"></textarea>` : empty('No eligible match', 'No faculty member meets all hard constraints. Review availability, qualifications, or existing assignments.')}<details class="excluded"><summary>Why ${excluded.length} faculty are ineligible</summary>${excluded.map(c => `<p><strong>${e(c.faculty.name)}</strong><br>${e(blockerText(section, c.faculty.id, c.reasons).join(' · '))}</p>`).join('')}</details><div class="dialog-actions">${editButton}<button class="button primary" type="submit" ${!eligible.length ? 'disabled' : ''}>${icon('check')} Approve assignment</button></div></form>`);
    const revision = state.revision;
    dialog.querySelector<HTMLFormElement>('#approve-form')!.onsubmit = async event => { event.preventDefault(); const data = new FormData(event.currentTarget as HTMLFormElement); await save({ type: 'approve', sectionId, facultyId: String(data.get('candidate')), reason: String(data.get('reason')) }, revision, 'Assignment approved. The professor’s schedule has been updated.', true); };
  }
  dialog.querySelector('[data-edit-section]')?.addEventListener('click', () => editSection(section.id));
}
function editFaculty(id: string) {
  const f = person(id), revision = state.revision;
  modal(e(f.name), `<form id="faculty-form"><div class="form-error" role="alert" hidden></div><label class="field-label" for="max-credits">Maximum teaching load (credit hours)</label><input id="max-credits" name="maxCredits" type="number" min="0" max="24" step="1" value="${f.maxCredits}" required><fieldset class="qualification-options"><legend>Qualified courses</legend>${state.courses.map(c => `<label><input type="checkbox" name="qualification" value="${c.id}" ${f.qualified.includes(c.id) ? 'checked' : ''}><span><strong>${c.id}</strong> ${e(c.name)}</span></label>`).join('')}</fieldset><div class="dialog-actions"><span class="muted">Existing assignments must remain valid.</span><button class="button primary" type="submit">Save faculty</button></div></form>`);
  dialog.querySelector<HTMLFormElement>('#faculty-form')!.onsubmit = async event => { event.preventDefault(); const data = new FormData(event.currentTarget as HTMLFormElement); await save({ type: 'faculty', faculty: { ...f, maxCredits: Number(data.get('maxCredits')), qualified: data.getAll('qualification').map(String) } }, revision, 'Faculty qualifications and capacity saved.', true); };
}
function editSection(id: string) {
  const section = state.sections.find(s => s.id === id)!, revision = state.revision;
  if (section.components) {
    modal('Prepared meeting information', `<p>${e(offeringName(section))}</p><p>${e(meetingText(section))}</p><p class="muted">These meetings come from the prepared semester dataset. Source updates are prepared before release; no spreadsheet upload is needed in the app.</p>`);
    return;
  }
  if (new Set(section.meetings.map(m => m.day)).size !== section.meetings.length) { notify('This section has multiple meetings on one day. Correct it through a spreadsheet reupload.', true); return; }
  modal(`Edit ${section.courseId} · ${section.number}`, `<form id="section-form"><div class="form-error" role="alert" hidden></div><div class="two-fields"><label><span class="field-label">Room</span><input name="room" value="${e(section.room)}" maxlength="80" required></label><label><span class="field-label">Seats</span><input name="seats" type="number" min="1" max="500" value="${section.seats}" required></label></div><fieldset class="meeting-editor"><legend>Existing meeting times</legend>${timeRows('meeting', section.meetings)}</fieldset>${section.source ? `<label class="field-label" for="override-reason">Reason for local override</label><textarea id="override-reason" name="overrideReason" required>${e(section.overrideReason || '')}</textarea><p>Imported values are the source. A local override blocks conflicting reuploads until reconciled.</p>${section.overrideReason ? '<button class="button" type="button" id="clear-override">Reconcile override for next import</button>' : ''}` : ''}<p class="muted">Changes are checked against the approved professor’s availability and schedule.</p><div class="dialog-actions"><button class="button primary" type="submit">Save section</button></div></form>`);
  dialog.querySelector('#clear-override')?.addEventListener('click', async () => {
    const reason = dialog.querySelector<HTMLTextAreaElement>('#override-reason')!.value.trim();
    await save({ type: 'clear-override', sectionId: section.id, reason }, revision, 'Override reconciled. Preview the incoming spreadsheet again.', true);
  });
  dialog.querySelector<HTMLFormElement>('#section-form')!.onsubmit = async event => { event.preventDefault(); const data = new FormData(event.currentTarget as HTMLFormElement); await save({ type: 'section', section: { ...section, room: String(data.get('room')), seats: Number(data.get('seats')), meetings: readWindows(data, 'meeting'), status: 'active', overrideReason: section.source ? String(data.get('overrideReason')).trim() : undefined } }, revision, 'Section information saved.', true); };
}
function readWindows(data: FormData, prefix: string): Meeting[] { return DAYS.filter(day => data.has(`${prefix}-${day}-enabled`)).map(day => ({ day, start: String(data.get(`${prefix}-${day}-start`)), end: String(data.get(`${prefix}-${day}-end`)) })); }
async function save(command: Command, revision: number, message: string, closeDialog = false) {
  if (busy) return;
  busy = true;
  const root = closeDialog ? dialog : app;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[type="submit"]')];
  buttons.forEach(b => { b.disabled = true; b.setAttribute('aria-busy', 'true'); });
  const errorBox = root.querySelector<HTMLElement>('.form-error');
  let stale = false;
  if (errorBox) errorBox.hidden = true;
  try {
    state = await adapter.execute(identity, command, revision);
    if (closeDialog) dialog.close();
    shell(); notify(message);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Something went wrong. Please try again.';
    if (errorBox) { errorBox.textContent = message; errorBox.hidden = false; errorBox.scrollIntoView({ block: 'nearest' }); }
    else notify(message, true);
    if (error instanceof DemoError && error.code === 'CONFLICT') {
      stale = true;
      state = await adapter.load(); shell();
      if (closeDialog && errorBox) {
        const refresh = document.createElement('button');
        refresh.type = 'button'; refresh.className = 'button'; refresh.textContent = 'Reload current details';
        refresh.onclick = () => {
          if (command.type === 'approve') review(command.sectionId);
          else if (command.type === 'faculty') editFaculty(command.faculty.id);
          else if (command.type === 'section') editSection(command.section.id);
          else { dialog.close(); notify('Latest data loaded. Open the assignment again to continue.'); }
        };
        errorBox.append(document.createElement('br'), refresh);
      } else notify(message, true);
    }
  } finally { busy = false; buttons.forEach(b => { b.disabled = stale; b.removeAttribute('aria-busy'); }); }
}
function bind() {
  app.querySelectorAll<HTMLFormElement>('[data-course-credit]').forEach(form => form.onsubmit = async event => {
    event.preventDefault(); if (busy) return; busy = true;
    const button = form.querySelector<HTMLButtonElement>('button')!; button.disabled = true;
    try {
      state = await adapter.execute(identity, { type: 'course-credits', courseId: form.dataset.courseCredit!, credits: Number(new FormData(form).get('credits')) }, state.revision);
      shell(); notify('Course credits confirmed.');
    } catch (error) { notify((error as Error).message, true); button.disabled = false; }
    finally { busy = false; }
  });
  app.querySelectorAll<HTMLDetailsElement>('[data-explain-section]').forEach(details => details.ontoggle = () => {
    if (!details.open) return;
    details.querySelector('div')!.innerHTML = recommendations(state, details.dataset.explainSection!).map(c => `<p><strong>${e(c.faculty.name)}</strong>: ${e((c.eligible ? c.explanation : c.reasons).join('; '))}</p>`).join('');
  });
  app.querySelector<HTMLSelectElement>('#term-select')!.onchange = async event => {
    if (busy) { (event.target as HTMLSelectElement).value = state.term.id; return; }
    if (staged.size) { notify('Save or discard pending approvals before switching semesters.', true); (event.target as HTMLSelectElement).value = state.term.id; return; }
    busy = true;
    try {
      const next = await adapter.load((event.target as HTMLSelectElement).value);
      state = next; dialog.close(); page = 'overview'; query = ''; sectionFilter = 'all';
      if (!state.faculty.some(f => f.id === identity.facultyId)) identity.facultyId = state.faculty[0].id;
      scheduleFaculty = state.faculty[0].id; shell();
    } catch (error) { notify((error as Error).message, true); shell(); }
    finally { busy = false; }
  };
  app.querySelectorAll<HTMLSelectElement>('[data-inline-section]').forEach(select => select.onchange = () => {
    if (busy) return;
    if (!staged.size) stagedRevision = state.revision;
    if (select.value) staged.set(select.dataset.inlineSection!, { facultyId: select.value, reason: staged.get(select.dataset.inlineSection!)?.reason ?? '' });
    else staged.delete(select.dataset.inlineSection!);
    shell(); app.querySelector<HTMLSelectElement>(`[data-inline-section="${CSS.escape(select.dataset.inlineSection!)}"]`)?.focus();
  });
  app.querySelectorAll<HTMLInputElement>('[data-inline-note]').forEach(input => input.oninput = () => { const selection = staged.get(input.dataset.inlineNote!); if (selection) selection.reason = input.value; });
  app.querySelector<HTMLSelectElement>('#assignment-sort')?.addEventListener('change', event => { assignmentSort = (event.target as HTMLSelectElement).value; shell(); });
  app.querySelector('#discard-approvals')?.addEventListener('click', () => { staged.clear(); shell(); });
  app.querySelector<HTMLButtonElement>('#save-approvals')?.addEventListener('click', async event => {
    if (busy) return; busy = true; (event.currentTarget as HTMLButtonElement).disabled = true;
    try { state = await adapter.execute(identity, { type: 'approve-batch', selections: [...staged].map(([sectionId, value]) => ({ sectionId, ...value })) }, stagedRevision); staged.clear(); shell(); notify('Pending assignments approved together.'); }
    catch (error) {
      if (error instanceof DemoError && error.code === 'CONFLICT') { state = await adapter.load(); staged.clear(); shell(); }
      const box = app.querySelector<HTMLElement>('#grid-error'); if (box) { box.textContent = (error as Error).message; box.hidden = false; box.scrollIntoView({ block: 'nearest' }); }
    } finally { busy = false; const button = app.querySelector<HTMLButtonElement>('#save-approvals'); if (button) button.disabled = !staged.size; }
  });
  app.querySelectorAll<HTMLButtonElement>('[data-page]').forEach(b => b.onclick = () => navigate(b.dataset.page!));
  app.querySelector<HTMLAnchorElement>('.brand')!.onclick = event => { event.preventDefault(); navigate('overview'); };
  app.querySelector<HTMLSelectElement>('#role')!.onchange = event => { identity.role = (event.target as HTMLSelectElement).value as Identity['role']; navigate('overview'); };
  const facultySelect = app.querySelector<HTMLSelectElement>('#faculty-identity');
  if (facultySelect) facultySelect.onchange = () => { identity.facultyId = facultySelect.value; shell(); };
  app.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(b => b.onclick = () => action(b.dataset.action!));
  app.querySelectorAll<HTMLButtonElement>('[data-review]').forEach(b => b.onclick = () => review(b.dataset.review!));
  app.querySelectorAll<HTMLButtonElement>('[data-preferences]').forEach(b => b.onclick = () => reviewPreferences(b.dataset.preferences!));
  app.querySelectorAll<HTMLButtonElement>('[data-faculty]').forEach(b => b.onclick = () => editFaculty(b.dataset.faculty!));
  const search = app.querySelector<HTMLInputElement>('#section-search');
  if (search) search.oninput = () => { const position = search.selectionStart; query = search.value; shell(); const next = app.querySelector<HTMLInputElement>('#section-search')!; next.focus(); next.setSelectionRange(position, position); };
  const filter = app.querySelector<HTMLSelectElement>('#section-filter');
  if (filter) filter.onchange = () => { sectionFilter = filter.value; shell(); app.querySelector<HTMLElement>('#section-filter')?.focus(); };
  const scheduleSelect = app.querySelector<HTMLSelectElement>('#schedule-faculty');
  if (scheduleSelect) scheduleSelect.onchange = () => { scheduleFaculty = scheduleSelect.value; shell(); };
  app.querySelectorAll<HTMLButtonElement>('[data-schedule-mode]').forEach(b => b.onclick = () => { scheduleMode = b.dataset.scheduleMode!; shell(); });
  const form = app.querySelector<HTMLFormElement>('#preferences-form');
  if (form) form.onsubmit = async event => {
    event.preventDefault(); const data = new FormData(form), intent = (event.submitter as HTMLButtonElement)?.value || 'draft';
    const pref: Preference = { facultyId: identity.facultyId, rankedCourses: Array.from({ length: 5 }, (_, i) => String(data.get(`rank-${i}`))).filter(Boolean), availability: readWindows(data, 'available'), preferred: readWindows(data, 'preferred'), status: intent as Preference['status'], updatedAt: new Date().toISOString() };
    await save({ type: 'preference', preference: pref }, state.revision, intent === 'submitted' ? 'Preferences submitted. Your scheduler can now review them.' : 'Draft saved in this browser.');
  };
}
function action(name: string) {
  if (name === 'export') {
    const blob = new Blob(['\uFEFF' + assignmentsCsv(state)], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `facultyplan-${state.term.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000); notify('Approved assignments exported.');
  }
  if (name === 'no-match' && state.sections.some(s => s.id === 'SEC-060')) review('SEC-060');
  if (name === 'reset') {
    modal('Reset planning for this semester?', '<p>This restores the prepared UK offerings and instructor list. Local preferences, confirmed credits, qualifications, limits, and approvals for this semester will be cleared.</p><div class="dialog-actions"><button class="button" id="cancel-reset">Keep my changes</button><button class="button danger" id="confirm-reset">Reset planning data</button></div>');
    dialog.querySelector<HTMLButtonElement>('#cancel-reset')!.onclick = () => dialog.close();
    dialog.querySelector<HTMLButtonElement>('#confirm-reset')!.onclick = async () => { try { state = await adapter.reset(); staged.clear(); dialog.close(); navigate('overview'); notify('Planning reset to the prepared UK offerings.'); } catch (error) { notify((error as Error).message, true); } };
  }
  if (name === 'guide') {
    modal('Plan with prepared offerings', '<ol class="guide"><li><strong>Browse offerings.</strong> Spring 2027 is already loaded with real UK sections, component meetings, rooms, and source instructors.</li><li><strong>Review course credits.</strong> Catalog values are preloaded. Confirm any credit hours still marked unknown.</li><li><strong>Confirm faculty settings.</strong> Manage qualifications and the semester teaching limit in Faculty directory.</li><li><strong>Submit preferences.</strong> In Professor view, choose an instructor and enter their course choices and availability.</li><li><strong>Approve assignments.</strong> Return to the overview, choose eligible professors inline, and save pending approvals together.</li></ol><div class="info-banner">This local prototype uses demo identity controls. Source instructor names do not create approved assignments.</div><button class="button" id="simulate-failure">Simulate next save failure</button>');
    dialog.querySelector<HTMLButtonElement>('#simulate-failure')!.onclick = () => { adapter.failNext = true; dialog.close(); notify('Demo failure armed. The next save will show a recoverable error.'); };
  }
}
window.addEventListener('storage', event => { if (event.key?.startsWith(STORAGE_KEY)) notify('Demo data changed in another tab. Your next save will recheck the latest version.'); });
async function start() {
  try { terms = await adapter.listTerms(); state = await adapter.load(); identity.facultyId = state.faculty[0].id; scheduleFaculty = state.faculty[0].id; shell(); }
  catch (error) {
    app.innerHTML = `<main class="startup-error"><h1>Let’s restore your workspace.</h1><p role="alert">${e((error as Error).message)}</p><button class="button primary" id="restore">Reset planning data</button><button class="button" id="retry">Try again</button></main>`;
    app.querySelector<HTMLButtonElement>('#restore')!.onclick = async () => { try { state = await adapter.reset(); terms = await adapter.listTerms(); identity.facultyId = state.faculty[0].id; scheduleFaculty = state.faculty[0].id; shell(); } catch (err) { notify((err as Error).message, true); } };
    app.querySelector<HTMLButtonElement>('#retry')!.onclick = () => void start();
  }
}
void start();
