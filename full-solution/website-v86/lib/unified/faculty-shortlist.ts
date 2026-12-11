import {z} from 'zod';

export const FACULTY_SHORTLIST_LIMIT=50;
export const facultyShortlistId=z.string().regex(/^jp-faculty-[\w-]{1,69}$/);
export const facultyShortlistPin=z.object({rev:z.number().int().min(1).max(999999)}).strict();
export type FacultyShortlistPin=z.output<typeof facultyShortlistPin>;
