import {z} from 'zod';

const email = z.string().trim().min(1, 'Email is required').email('Enter a valid email');
const password = z.string().min(6, 'At least 6 characters');

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
});
export type LoginForm = z.infer<typeof loginSchema>;

export const registerSchema = z
  .object({
    displayName: z.string().trim().min(1, 'Name is required').max(80, 'Max 80 characters'),
    email,
    password,
    confirm: z.string(),
  })
  .refine(v => v.password === v.confirm, {message: 'Passwords do not match', path: ['confirm']});
export type RegisterForm = z.infer<typeof registerSchema>;

export const resetSchema = z.object({email});
export type ResetForm = z.infer<typeof resetSchema>;

// ---- task form ----
const recurrenceSchema = z
  .object({
    freq: z.enum(['daily', 'weekly', 'monthly', 'yearly', 'custom']),
    interval: z.number().int('Whole number').min(1, 'At least 1').max(365, 'At most 365'),
    unit: z.enum(['day', 'week', 'month', 'year']).optional(),
    byWeekday: z.array(z.number().int().min(0).max(6)).optional(),
    until: z.date().nullable().optional(),
  })
  .refine(r => r.freq !== 'custom' || !!r.unit, {message: 'Choose a unit', path: ['unit']});

export const taskFormSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(300, 'Max 300 characters'),
    description: z.string().max(20000, 'Too long'),
    priority: z.enum(['low', 'medium', 'high', 'urgent']),
    status: z.enum(['pending', 'in_progress', 'completed', 'cancelled']),
    startDate: z.date().nullable(),
    dueDate: z.date().nullable(),
    reminderAt: z.date().nullable(),
    recurrence: recurrenceSchema.nullable(),
    folderId: z.string().max(64).nullable(),
    categoryId: z.string().max(64).nullable(),
    projectId: z.string().max(64).nullable(),
    subtasks: z.array(z.object({id: z.string(), title: z.string().trim().min(1).max(300), done: z.boolean()})).max(100, 'At most 100 subtasks'),
    dependsOn: z.array(z.string().max(64)).max(20, 'At most 20 dependencies'),
    boardColumn: z.enum(['backlog', 'todo', 'in_progress', 'review']),
  })
  .superRefine((v, ctx) => {
    if (v.startDate && v.dueDate && v.dueDate.getTime() < v.startDate.getTime()) {
      ctx.addIssue({code: 'custom', path: ['dueDate'], message: 'Due date is before the start date'});
    }
    if (v.recurrence && !v.dueDate) {
      ctx.addIssue({code: 'custom', path: ['recurrence'], message: 'Set a due date to make this task repeat'});
    }
    if (v.reminderAt && v.dueDate && v.reminderAt.getTime() > v.dueDate.getTime()) {
      ctx.addIssue({code: 'custom', path: ['reminderAt'], message: 'Reminder is after the due date'});
    }
    if (v.recurrence?.until && v.dueDate && v.recurrence.until.getTime() < v.dueDate.getTime()) {
      ctx.addIssue({code: 'custom', path: ['recurrence'], message: 'Repeat end date is before the due date'});
    }
  });
export type TaskForm = z.infer<typeof taskFormSchema>;

// ---- event form ----
export const eventFormSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(300, 'Max 300 characters'),
    description: z.string().max(20000, 'Too long'),
    startAt: z.date(),
    endAt: z.date(),
    allDay: z.boolean(),
    location: z.string().max(100, 'Max 100 characters'),
    color: z.string().max(20),
    folderId: z.string().max(64).nullable(),
    reminderAt: z.date().nullable(),
    recurrence: recurrenceSchema.nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.endAt.getTime() < v.startAt.getTime()) {
      ctx.addIssue({code: 'custom', path: ['endAt'], message: 'End time is before the start time'});
    }
    if (v.reminderAt && v.reminderAt.getTime() > v.startAt.getTime()) {
      ctx.addIssue({code: 'custom', path: ['reminderAt'], message: 'Reminder is after the start time'});
    }
  });
export type EventForm = z.infer<typeof eventFormSchema>;

export const profileSchema = z.object({
  displayName: z.string().trim().min(1, 'Name is required').max(80, 'Max 80 characters'),
});
export type ProfileForm = z.infer<typeof profileSchema>;
