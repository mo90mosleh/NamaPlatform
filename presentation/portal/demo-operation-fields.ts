import {editsKey, readEdits, type EditableData} from './demo-store';

type Option = {value: string; label: string};
export type Field = {name: string; label: string; optional?: boolean; options?: Option[]; type?: 'number' | 'textarea'};
export type Values = Record<string, string>;
export type Change = {key: string; next: unknown; href: string};
export type Operation = {
  title: string;
  fields: Field[];
  prepare: (v: Values) => Change;
  defaults?: (id: string) => Values;
};

export const option = (value: string, label: string): Option => ({value, label});
export const input = (name: string, label: string, optional = false, type?: Field['type']): Field => ({name, label, optional, type});
export const select = (name: string, label: string, options: Option[], optional = false): Field => ({name, label, options, optional});
export const id = () => crypto.randomUUID();
export const nullable = (value: string) => value || null;

export function unique(rows: {code: string | null; id: string}[], code: string, except?: string) {
  if (rows.some(row => row.id !== except && row.code?.toLowerCase() === code.toLowerCase())) {
    throw Error('این کد قبلاً ثبت شده است.');
  }
}

export const defaults = (fields: Field[], record?: object): Values => Object.fromEntries(
  fields.map(field => [field.name, String((record as Record<string, unknown> | undefined)?.[field.name] ?? '')]),
);
export const saveDemoEdits = (updates: Partial<EditableData>, href: string): Change => ({
  key: editsKey, next: {...readEdits(), ...updates}, href,
});
