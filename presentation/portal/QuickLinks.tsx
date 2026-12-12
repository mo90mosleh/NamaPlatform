import {useAvailability} from './AvailabilityContext';
import {useDemoPreference} from './demo-preferences';
import {useState, type FormEvent} from 'react';
import {Link2, ChartNoAxesCombined, ClipboardList, Plus, Target, Search, Trash2} from 'lucide-react';
import {config} from './api';
import {availablePowerBiReports} from './KpiMonitoring';
import {loadPortfolio} from './okr/portfolio-storage';
import {PowerBiIcon} from './PowerBiReports';
import type {Data} from './types';
import {normalizeSearch} from './architecture-navigation';
import {Modal} from './Modal';
import {Link} from './ui';
import './quick-links.css';

const types = {
  url: {label: 'URL', icon: Link2, route: ''},
  process: {label: 'فرآیند', icon: ClipboardList, route: '/processes/'},
  kpi: {label: 'شاخص', icon: ChartNoAxesCombined, route: '/kpis/'},
  objective: {label: 'هدف', icon: Target, route: '/okr/'},
  powerBi: {label: 'داشبورد Power BI', icon: PowerBiIcon, route: '/kpis/power-bi/'},
};
type Kind = keyof typeof types;
type Shortcut = {kind: Kind; id: string; title?: string};
type Destination = {id: string; name: string};
const kinds = Object.keys(types) as Kind[];

function externalUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function parseShortcuts(value: unknown, defaults: Shortcut[]): Shortcut[] {
  return Array.isArray(value) ? value.filter((item): item is Shortcut =>
    item && kinds.includes(item.kind) && typeof item.id === 'string') : defaults;
}

function loadShortcuts(key: string, defaults: Shortcut[]): Shortcut[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return parseShortcuts(value, defaults);
  } catch {/* Browser storage unavailable. */}
  return defaults;
}

export function QuickLinks({data}: {data: Data}) {
  const availability=useAvailability(), commercial=availability.mode==='commercial';
  const portfolio = availability.canView('okr') ? loadPortfolio(data) : null;
  const destinations: Record<Kind, Destination[]> = {
    url: [],
    process: (!commercial||availability.canView('process')?data.nodes:[]).filter(node => node.kind === 'PROCESS'),
    kpi: !commercial||availability.canView('kpi')?data.kpis:[],
    objective: (portfolio?.objectives??[]).map(goal => ({id: goal.id, name: goal.title})),
    powerBi: availablePowerBiReports(data),
  };
  const owner = (data.user.personId || data.user.email).trim().toLowerCase() || (config.demoManagement ? 'demo-browser' : data.user.name);
  const key = (config.commercial ? 'nama-commercial-quick-links:' : 'nama-quick-links-v1:') + JSON.stringify([data.organization.id, owner]);
  const defaults = config.demoManagement
    ? kinds.flatMap(kind => destinations[kind][0] ? [{kind, id: destinations[kind][0].id}] : [])
    : [];
  const enabledKinds=commercial?kinds.filter(kind=>destinations[kind].length>0):kinds;
  if(!enabledKinds.length)return null;
  return <QuickLinkList enabledKinds={enabledKinds} key={commercial?key+enabledKinds.join(','):key} storageKey={key}
    personId={commercial?undefined:data.user.personId} defaults={defaults} destinations={destinations} commercial={commercial}/>;
}

function QuickLinkList({storageKey, personId, defaults, destinations, enabledKinds, commercial}: {
  storageKey: string; personId?: string; defaults: Shortcut[]; destinations: Record<Kind, Destination[]>; enabledKinds: Kind[]; commercial:boolean;
}) {
  const [localLinks, setLinks] = useState(() => personId ? defaults : loadShortcuts(storageKey, defaults));
  const preference = useDemoPreference<Shortcut>(personId, 'quick-links', value=>parseShortcuts(value, defaults));
  const links = personId ? preference.value ?? defaults : localLinks;
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<Kind>(enabledKinds.includes('process')?'process':enabledKinds[0]);
  const [id, setId] = useState('');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [remove, setRemove] = useState<Shortcut | null>(null);
  const [error, setError] = useState('');
  const choices = destinations[kind].filter(item => !links.some(link => link.kind === kind && link.id === item.id));

  const matches = choices.filter(item => normalizeSearch(item.name).includes(normalizeSearch(query)));
  const picked = choices.find(item => item.id === id);

  async function save(next: Shortcut[]) {
    if (personId) return preference.save(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setLinks(next);
      setError('');
      return true;
    } catch {
      setError('ذخیرهٔ لینک‌های سریع در مرورگر انجام نشد.');
      return false;
    }
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = kind==='url' ? externalUrl(url) : picked?.id;
    if (!target || (kind==='url' && !title.trim())) {
      setError('نشانی معتبر و عنوان لینک را وارد کنید.');
      return;
    }
    if (links.some(link=>link.kind===kind&&link.id===target)) {
      setError('این لینک از قبل ثبت شده است.');
      return;
    }
    if (await save([...links, {kind, id:target, title:title.trim() || undefined}])) {
      setId('');
      setQuery('');
      setTitle('');
      setUrl('');
      setAdding(false);
    }
  }

  return <section className="panel quick-links" aria-labelledby="quick-links-title">
    <header className="quick-links-heading">
      <h2 id="quick-links-title">لینک‌های سریع</h2>
      <button type="button" className="secondary quick-link-add" aria-expanded={adding} aria-controls={adding ? 'quick-link-form' : undefined}
        disabled={preference.disabled} onClick={() => setAdding(!adding)}><Plus size={16}/>افزودن لینک</button>
    </header>
    {adding && <form id="quick-link-form" className="quick-link-form" onSubmit={add}>
      <label>نوع لینک<select value={kind} onChange={event => {setKind(event.target.value as Kind);setId('');setQuery('');setSearchOpen(false);}}>
        {enabledKinds.map(value => <option key={value} value={value}>{types[value].label}</option>)}
      </select></label>
      {kind==='url'?<label>نشانی URL<input dir="ltr" type="url" value={url} onChange={e=>setUrl(e.target.value)} required/></label>:
      <div className="quick-destination" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setSearchOpen(false);}}
        onKeyDown={event=>{if(event.key==='Escape')setSearchOpen(false);}}>
        <label>مقصد<input type="search" placeholder="جست‌وجوی مقصد" value={searchOpen ? query : picked?.name ?? query}
          onFocus={()=>setSearchOpen(true)} onClick={()=>setSearchOpen(true)}
          onChange={event=>{setQuery(event.target.value);setId('');setSearchOpen(true);}}
          aria-expanded={searchOpen} aria-controls={searchOpen?'quick-destinations':undefined}/></label>
        {searchOpen&&<div id="quick-destinations" className="panel quick-destination-options" role="group" aria-label="نتایج مقصد">
          {matches.map(item=><button type="button" key={item.id} onClick={()=>{setId(item.id);setTitle(item.name);setQuery('');setSearchOpen(false);}}>{item.name}</button>)}
          {!matches.length&&<p className="empty-inline">مقصدی پیدا نشد.</p>}
        </div>}
      </div>}
      <label>عنوان کارت<input maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} required={kind==='url'} placeholder={picked?.name}/></label>
      <button className="primary" disabled={preference.disabled || (kind==='url'?!url.trim()||!title.trim():!id)}>ذخیره لینک</button>
    </form>}
    {(error || preference.error) && <p className="alert error" role="alert">{error || preference.error}</p>}
    {links.some(link=>enabledKinds.includes(link.kind)&&(link.kind==='url'||destinations[link.kind].some(item=>item.id===link.id)))
      ? <ul className="quick-link-grid">{links.filter(link=>enabledKinds.includes(link.kind)&&(link.kind==='url'||destinations[link.kind].some(item=>item.id===link.id))).map(link => {
      const type = types[link.kind];
      const Icon = type.icon;
      const item = destinations[link.kind].find(destination => destination.id === link.id);
      const label = link.title || item?.name || (link.kind==='url'?link.id:'مقصد در دسترس نیست');
      const content = <>
        <span className="quick-link-icon" aria-hidden="true"><Icon size={19}/></span>
        <span className="quick-link-copy"><strong>{label}</strong><small>{type.label}</small></span>
      </>;
      return <li key={link.kind + ':' + link.id} data-kind={link.kind}>
        {link.kind==='url' && externalUrl(link.id) ? <a className="quick-link-target" href={externalUrl(link.id)} target="_blank" rel="noopener noreferrer">{content}</a> :
          item ? <Link className="quick-link-target" to={type.route + encodeURIComponent(link.id)}>{content}</Link>
          : <span className="quick-link-target">{content}</span>}
        <button type="button" className="icon-button" aria-label={'حذف لینک ' + label}
          title="حذف لینک" disabled={preference.disabled} onClick={() => setRemove(link)}><Trash2 size={15}/></button>
      </li>;
    })}</ul> : !commercial&&<p className="empty-inline">هنوز لینک سریعی اضافه نکرده‌اید.</p>}
    {remove&&<Modal className="quick-link-confirm panel" label="حذف لینک سریع" onClose={()=>setRemove(null)}>
      <h2>این لینک سریع حذف شود؟</h2>
      <div className="quick-link-confirm-actions"><button autoFocus type="button" className="secondary" onClick={()=>setRemove(null)}>انصراف</button>
      <button type="button" className="primary" disabled={preference.disabled} onClick={async ()=>{if(await save(links.filter(link=>link!==remove)))setRemove(null);}}>حذف لینک</button></div>
    </Modal>}
  </section>;
}
