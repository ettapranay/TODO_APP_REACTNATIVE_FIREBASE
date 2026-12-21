import type {BaseEntity} from './common';

export interface Project extends BaseEntity {
  name: string;
  color: string;
}
export type ProjectInput = Partial<Pick<Project, 'name' | 'color'>>;
