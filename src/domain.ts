export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const;
export type Day = typeof DAYS[number];
export type Meeting = { day: Day; start: string; end: string; room?: string; componentId?: string; componentName?: string; startDate?: string; endDate?: string };
export type Faculty = { id: string; name: string; title: string; initials: string; qualified: string[]; maxCredits: number };
export type CreditRule = { min: number; max: number; label: string; page: number };
// A zero without a creditRule is unknown. A catalog rule of (0) is a known zero-credit course.
export type Course = { id: string; name: string; credits: number; area: string; creditRule?: CreditRule };
export type Component = { id: string; name: string; room: string; sourceInstructor: string; sourceRow: number; startDate: string; endDate: string; scheduled: boolean };
export type Section = { id: string; courseId: string; number: string; title?: string; meetings: Meeting[]; seats: number; room: string; components?: Component[]; externalId?: string; status?: 'active' | 'unscheduled' | 'canceled'; sourceInstructor?: string; source?: { file: string; sheet: string; rows: number[] }; overrideReason?: string };
export type Preference = { facultyId: string; rankedCourses: string[]; availability: Meeting[]; preferred: Meeting[]; status: 'draft' | 'submitted'; updatedAt: string };
export type Assignment = { id: string; facultyId: string; sectionId: string; approvedAt: string; reason: string };
export type AuditEvent = { id: string; at: string; actor: string; action: string; detail: string; facultyId?: string };
export type Term = { id: string; name: string };
export type ImportRecord = { id: string; file: string; sheet: string; at: string; added: number; updated: number; canceled: number; mapping: Record<string, number>; headers: string[]; sourceRows: string[][] };
// A State is one term's snapshot. Adapters must never combine different terms for matching.
export type State = { version: 1; revision: number; term: Term; imports: ImportRecord[]; faculty: Faculty[]; courses: Course[]; sections: Section[]; preferences: Preference[]; assignments: Assignment[]; audit: AuditEvent[]; creditCatalogVersion?: string };
export type Identity = { role: 'scheduler' | 'faculty'; facultyId: string };
export type Candidate = { faculty: Faculty; eligible: boolean; reasons: string[]; courseRank: number; outsidePreferred: number; load: number; credits: number; explanation: string[] };
export const TERM = 'Spring 2027';
export const DEFAULT_TERM: Term = { id: 'spring-2027', name: TERM };
export const TIMEZONE = 'America/New_York';
export const hasKnownCredits = (course: Course) => !!course.creditRule || course.credits > 0;
export const creditText = (course: Course) => hasKnownCredits(course) ? `${course.credits} credits` : 'Credits unknown';
