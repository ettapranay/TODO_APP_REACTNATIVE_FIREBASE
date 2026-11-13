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

export const profileSchema = z.object({
  displayName: z.string().trim().min(1, 'Name is required').max(80, 'Max 80 characters'),
});
export type ProfileForm = z.infer<typeof profileSchema>;
