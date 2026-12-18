import identity from './demo-identity.json';
import {demoAdminActive} from './demo-auth';
import {withDemoSamples} from "./demo-samples";
import {apqcByCode} from './apqc-reference';
import type {Data} from './types';
import {emptyGovernance, raciRoles, sampleGovernance, type Governance} from './process-governance';

export const editsKey = 'nama-demo-edits-v1';

export type EditableData = Pick<Data, 'organization' | 'units' | 'positions' | 'persons' |
  'nodes' | 'kpis' | 'kpiOrgLinks' | 'assignments' | 'profiles' | 'trainingVideos' | 'governance'>;

export function readEdits(): Partial<EditableData> {
  try { return JSON.parse(localStorage.getItem(editsKey) ?? '{}') ?? {}; }
  catch { return {}; }
}

export function applyDemoEdits(data: Data): Data {
  const edits = readEdits();
  const merged = {...withDemoSamples(data), ...edits};
  const portraits:Record<string,string> = identity.portraits;
  return {...merged, organization:{...merged.organization,logo_data_url:merged.organization.logo_data_url || identity.logo},
    persons:merged.persons.map(person=>({...person,avatar_data_url:person.avatar_data_url || portraits[person.id]})), governance: {...sampleGovernance(data), ...edits.governance}, user: demoAdminActive()
    ? {name: 'مدیر دمو', email: '', role: 'ADMIN'}
    : data.user};
}

const tables = {
  'org-units': {key: 'units', fields: ['name', 'code', 'parent_id']},
  positions: {key: 'positions', fields: ['title', 'org_unit_id', 'reports_to_position_id']},
  persons: {key: 'persons', fields: ['display_name', 'email', 'phone', 'extension', 'avatar_data_url']},
  assignments: {key: 'assignments', fields: ['person_id', 'position_id']},
  'training-videos': {key: 'trainingVideos', fields: ['process_id', 'title', 'external_url']},
} as const;

function fields(value: unknown, names: readonly string[]) {
  const input = value as Record<string, unknown> | undefined;
  return Object.fromEntries(names.flatMap(name => {
    const field = input?.[name];
    return typeof field === 'string' ? [[name, field.trim() || null]] : field === null ? [[name, null]] : [];
  }));
}

type RecordRow = {id: string; [name: string]: unknown};
function ensureParent(rows: RecordRow[], field: string, parent: unknown, id?: string) {
  const seen = new Set<unknown>([id]);
  while (parent) {
    if (seen.has(parent)) throw Error('انتخاب این بالادست باعث ایجاد چرخه می‌شود.');
    seen.add(parent);
    parent = rows.find(row => row.id === parent)?.[field];
  }
}

export function updateDemoData(data: Data, path: string, method: string, value?: unknown) {
  if (!demoAdminActive()) throw Error('ابتدا فضای مدیریت دمو را باز کنید.');
  const [kind, id] = path.split('/');
  const {organization, units, positions, persons, assignments, profiles, trainingVideos} = data;
  let savedId = id;
  const currentData = {organization, units, positions, persons, assignments, profiles, trainingVideos};
  const edits = readEdits();
  if (kind === 'organization' && method === 'PATCH') {
    edits.organization = {...organization, ...fields(value, ['name', 'display_name', 'primary_color', 'logo_data_url'])};
  } else if (kind === 'process-governance' && method === 'PUT' && id && data.nodes.some(node => node.id === id && node.kind === 'PROCESS')) {
    const change = value as Partial<Governance>;
    const next = {...(data.governance?.[id] ?? emptyGovernance), ...change};
    const validPosition = (position: string) => positions.some(row => row.id === position);
    if (next.apqc && !apqcByCode.has(next.apqc)) throw Error('دسته APQC معتبر نیست.');
    if (next.raci.some(row => {
      const roles = Object.values(row.roles);
      return !row.activity.trim() || !roles.includes('R') || roles.filter(role => role === 'A').length !== 1
        || Object.entries(row.roles).some(([position, role]) => !validPosition(position) || !Object.hasOwn(raciRoles, role));
    })) throw Error('هر فعالیت باید دست‌کم یک مسئول اجرا و دقیقاً یک سمت پاسخ‌گو داشته باشد.');
    if (next.doa.some(row => !row.decision.trim() || !row.condition.trim() || !validPosition(row.position)
      || (row.escalation && (!validPosition(row.escalation) || row.escalation === row.position)))) {
      throw Error('تصمیم، شرط و سمت دارای اختیار را تکمیل کنید. سمت ارجاع باید متفاوت باشد.');
    }
    edits.governance = {...edits.governance, [id]: next};
  } else if (kind === 'profiles' && method === 'PUT' && data.nodes.some(node => node.id === id && node.kind === 'PROCESS')) {
    const profile = {
      ...profiles.find(row => row.process_id === id), process_id: id, updated_at: new Date().toISOString(),
      ...fields(value, ['objective', 'start_event', 'end_event', 'inputs', 'outputs', 'roles', 'expected_outcome', 'notes']),
    } as Data['profiles'][number];
    edits.profiles = [...profiles.filter(row => row.process_id !== id), profile];
  } else {
    const table = tables[kind as keyof typeof tables];
    if (!table) throw Error('عملیات پشتیبانی نمی‌شود.');
    const rows = (currentData[table.key] ?? []) as RecordRow[];
    const current = rows.find(row => row.id === id);
    const clean = fields(value, table.fields);
    let next: RecordRow[];
    if (method === 'DELETE' && current) {
      const hasDependency = kind === 'org-units' && (units.some(u => u.parent_id === id) || positions.some(p => p.org_unit_id === id) || data.nodes.some(n => n.owner_org_unit_id === id) || data.kpiOrgLinks?.some(l => l.org_unit_id === id))
        || kind === 'positions' && (positions.some(p => p.reports_to_position_id === id)
          || Object.values(data.governance ?? {}).some(record => record.raci.some(row => Object.hasOwn(row.roles, id))
            || record.doa.some(row => row.position === id || row.escalation === id)) || assignments.some(a => a.position_id === id) || data.kpiOrgLinks?.some(l => l.position_id === id))
        || kind === 'persons' && (assignments.some(a => a.person_id === id) || data.kpis.some(k => 'owner_person_id' in k && k.owner_person_id === id));
      if (hasDependency) throw Error('این رکورد وابستگی دارد و قابل حذف نیست.');
      next = rows.filter(row => row.id !== id);
    } else if ((method === 'POST' && !id) || (method === 'PATCH' && current)) {
      if (kind === 'org-units') ensureParent(rows, 'parent_id', clean.parent_id, id);
      if (kind === 'positions') ensureParent(rows, 'reports_to_position_id', clean.reports_to_position_id, id);
      if (kind === 'assignments' && assignments.some(a => a.id !== id && a.person_id === clean.person_id && a.position_id === clean.position_id)) {
        throw Error('این شخص قبلاً به این سمت تخصیص داده شده است.');
      }
      next = current ? rows.map(row => row.id === id ? {...row, ...clean} : row)
        : [...rows, {...(kind === 'org-units' ? {sort_order: Math.max(0, ...units.map(u => u.sort_order)) + 1} : {}), ...clean, id: (savedId=crypto.randomUUID())}];
    } else throw Error('رکورد پیدا نشد یا عملیات معتبر نیست.');
    if(kind==='persons'&&method!=='DELETE'){
      const ids=(value as {position_ids?:unknown})?.position_ids;
      if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||
        ids.some(id=>!positions.some(position=>position.id===id)))throw Error('حداقل یک سمت معتبر و بدون تکرار انتخاب کنید.');
      edits.assignments=[
        ...assignments.filter(row=>row.person_id!==savedId||ids.includes(row.position_id)),
        ...ids.filter(id=>!assignments.some(row=>row.person_id===savedId&&row.position_id===id))
          .map(position_id=>({id:crypto.randomUUID(),person_id:savedId,position_id}))
      ];
    }
    Object.assign(edits, {[table.key]: next});
  }
  try { localStorage.setItem(editsKey, JSON.stringify(edits)); }
  catch { throw Error('ذخیرهٔ تغییرات در مرورگر ممکن نیست. فضای ذخیره‌سازی یا تنظیمات مرورگر را بررسی کنید.'); }
  return {ok: true,savedId};
}
