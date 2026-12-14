import { useAvailability } from './AvailabilityContext';
import { ManualKpiForm } from './ManualKpiForm';
import { EditAction } from './EditAction';
import { Modal } from './Modal';
import { openTableRow, useTableSort } from './SortableTable';
import { activeKpiTargets } from './okr/kpi-targets';
import { loadPortfolio } from './okr/portfolio-storage';
import { KpiMonitoring, latestKpiValue } from './KpiMonitoring';
import { kpiOrganization } from './kpi-organization';
import { useOrganizationFilters, OrganizationFilters, OrganizationFilterNote } from './OrganizationFilters';
const readiness: Record<string, string> = {
  UNASSESSED: 'بررسی‌نشده',
  DEFINED: 'تعریف‌شده',
  GAP: 'نیازمند داده',
  READY: 'آمادهٔ پایش',
};
function Badge({ value }: { value: string }) {
  return <span className={'badge status-' + value.toLowerCase()}>{readiness[value] ?? value}</span>;
}
import { useState } from 'react';
import { config } from './api';
import { Heading, Empty, Link, number } from './ui';
import { Requirements } from './References';
import type { Data } from './types';
import type { KpiExtension } from './KpiMonitoring';
export function KPIList({
  data,
  id,
  reportId,
  refresh,
  extension,
}: {
  extension?: KpiExtension;
  data: Data;
  id?: string;
  reportId?: string;
  refresh: () => Promise<void>;
}) {
  const availability = useAvailability();
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [scope, setScope] = useState(''),
    filter = useOrganizationFilters(data, 'kpis');
  const sort = useTableSort();
  const columnLabels = [
    'کد',
    'عنوان شاخص',
    'سطح ارزیابی',
    'سمت یا دپارتمان مرتبط',
    'تناوب',
    'آمادگی داده',
    'مقدار واقعی',
  ];
  if (id) {
    const k = data.kpis.find((x) => x.id === id),
      latest = config.demoManagement || config.commercial ? latestKpiValue(data, id) : undefined;
    if (!k) return <Empty title="شاخص پیدا نشد" text="شاخص موردنظر در دسترس نیست." />;
    return (
      <>
        <div className="kpi-profile-page">
          <Heading
            title={k.name}
            description="شناسنامهٔ شاخص عملکرد"
            action={
              <>
                <bdi className="code">{k.code}</bdi>
                {(config.demoManagement || config.commercial) &&
                  data.user.role === 'ADMIN' &&
                  !k.archived_at && <EditAction label="ویرایش شاخص" onClick={() => setEditing(true)} />}
              </>
            }
          />
          <div className="detail-grid">
            <section className="panel padded">
              <div className="panel-title">
                <h2>تعریف شاخص</h2>
                <Badge value={k.readiness_status} />
              </div>
              <p className="description">{k.description}</p>
              <div className="formula">
                <small>فرمول</small>
                <p>{k.formula_text ?? 'ثبت نشده'}</p>
              </div>
              <div className="facts">
                <div>
                  <span>سطح ارزیابی</span>
                  <b>{kpiOrganization(data, k.id).label}</b>
                </div>
                <div>
                  <span>دپارتمان مرتبط</span>
                  <b>
                    {kpiOrganization(data, k.id)
                      .units.map((u) => u.name)
                      .join('، ') || 'تعیین نشده'}
                  </b>
                </div>
                <div>
                  <span>سمت مرتبط</span>
                  <b>
                    {kpiOrganization(data, k.id)
                      .roles.map((p) => p.title)
                      .join('، ') || '—'}
                  </b>
                </div>
                <div>
                  <span>واحد سنجش</span>
                  <b>{k.unit ?? '—'}</b>
                </div>
                <div>
                  <span>تناوب</span>
                  <b>{k.frequency ?? '—'}</b>
                </div>
                <div>
                  <span>منبع داده</span>
                  <b>{k.data_source ?? '—'}</b>
                </div>
              </div>
            </section>
            {extension?.detail ??
              (latest ? (
                <section className="panel padded">
                  <h2>آخرین مقدار ثبت‌شده</h2>
                  <p>
                    {number.format(latest.value)} {k.unit}
                  </p>
                  <Link to="/kpis">داشبورد شاخص‌ها</Link>
                </section>
              ) : (
                <Empty
                  title="هنوز اندازه‌گیری ثبت نشده است"
                  text="مقدار واقعی پس از ثبت اندازه‌گیری در این بخش نمایش داده می‌شود."
                />
              ))}{' '}
          </div>
          <Requirements data={data} kpiId={k.id} />
        </div>
        {editing && data.user.role === 'ADMIN' && (
          <Modal className="panel record-editor" label="ویرایش شاخص" onClose={() => setEditing(false)}>
            {extension?.editor?.(() => setEditing(false)) ?? (
              <ManualKpiForm data={data} id={k.id} refresh={refresh} close={() => setEditing(false)} />
            )}
          </Modal>
        )}
      </>
    );
  }
  const rows = data.kpis.filter((k) => {
    const organization = kpiOrganization(data, k.id);
    return (
      (!extension?.includes || extension.includes(k.id)) &&
      (!search || (k.name + ' ' + k.code).includes(search)) &&
      (!status || k.readiness_status === status) &&
      (!scope || organization.scope === scope) &&
      (!filter.kpiIds || filter.kpiIds.has(k.id))
    );
  });
  const profiles = (values?: ReadonlyMap<string, number>) => (
    <>
      <div className="toolbar">
        <input
          className="search"
          aria-label="جست‌وجو در شاخص‌ها"
          placeholder="نام یا کد شاخص"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select aria-label="سطح ارزیابی" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="">همهٔ شاخص‌ها</option>
          <option value="DEPARTMENT">شاخص‌های دپارتمان</option>
          <option value="POSITION">شاخص‌های سمت سازمانی</option>
          <option value="ORGANIZATION">سازمانی</option>
        </select>
        <select aria-label="وضعیت آمادگی" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">همهٔ وضعیت‌ها</option>
          {Object.entries(readiness).map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
        {extension?.scope}
        <OrganizationFilters data={data} filter={filter} />
        {(config.demoManagement || config.commercial) && data.user.role === 'ADMIN' && (
          <button type="button" className="secondary" onClick={() => setCreating(true)}>
            تعریف شاخص
          </button>
        )}
      </div>
      {creating && data.user.role === 'ADMIN' && (
        <Modal className="panel record-editor" label="تعریف شاخص" onClose={() => setCreating(false)}>
          {extension?.editor?.(() => setCreating(false)) ?? (
            <ManualKpiForm data={data} refresh={refresh} close={() => setCreating(false)} />
          )}
        </Modal>
      )}
      <OrganizationFilterNote filter={filter} kpi />
      {sort.mobilePicker(columnLabels)}
      <section className="panel table-wrap layout-table" tabIndex={0}>
        <table>
          <thead>
            <tr>{columnLabels.map(sort.header)}</tr>
          </thead>
          <tbody>
            {sort
              .ordered(rows, (k, i) => {
                const org = kpiOrganization(data, k.id);
                return [
                  k.code,
                  k.name,
                  org.label,
                  org.roles.map((role) => role.title).join('، ') ||
                    org.units.map((unit) => unit.name).join('، '),
                  k.frequency,
                  readiness[k.readiness_status] ?? k.readiness_status,
                  values?.get(k.id),
                ][i];
              })
              .map((k) => {
                const latest = extension ? extension.latest.get(k.id) : values?.get(k.id);
                return (
                  <tr
                    key={k.id}
                    className="clickable-table-row"
                    onClick={(event) => openTableRow(event, '/kpis/' + k.id)}
                  >
                    <td data-label="کد">
                      <bdi className="code">{k.code}</bdi>
                    </td>
                    <td data-label="عنوان شاخص">
                      <Link to={'/kpis/' + k.id}>{k.name}</Link>
                      <small>{k.data_source}</small>
                    </td>
                    <td data-label="سطح ارزیابی">
                      <span className="badge neutral">{kpiOrganization(data, k.id).label}</span>
                    </td>
                    <td data-label="سمت یا دپارتمان مرتبط">
                      {kpiOrganization(data, k.id).roles.map((p) => (
                        <div key={p.id}>
                          {p.title}
                          <small>{data.units.find((u) => u.id === p.org_unit_id)?.name}</small>
                        </div>
                      ))}
                      {!kpiOrganization(data, k.id).roles.length &&
                        (kpiOrganization(data, k.id)
                          .units.map((u) => u.name)
                          .join('، ') ||
                          'تعیین نشده')}
                    </td>
                    <td data-label="تناوب">{k.frequency}</td>
                    <td data-label="آمادگی داده">
                      <Badge value={k.readiness_status} />
                    </td>
                    <td data-label="مقدار واقعی" className="muted">
                      {latest === undefined ? 'ثبت نشده' : number.format(latest) + ' ' + (k.unit ?? '')}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
        {!rows.length && <p className="empty-inline">شاخصی با این مشخصات پیدا نشد.</p>}
      </section>
    </>
  );
  return config.demoManagement || config.commercial ? (
    <KpiMonitoring
      extension={extension}
      refresh={refresh}
      reportId={reportId}
      key={data.organization.id + ':' + data.user.role}
      data={data}
      profiles={profiles}
      legacyReferences={availability.canView('okr') ? activeKpiTargets(loadPortfolio(data)) : new Map()}
    />
  ) : (
    <>
      <Heading title="شاخص‌های ارزیابی عملکرد" />
      {profiles()}
    </>
  );
}
