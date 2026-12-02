import {Pencil} from 'lucide-react';

export function EditAction({label, onClick, expanded}: {label: string; onClick: () => void; expanded?: boolean}) {
  return <button type="button" className="secondary section-edit-action" onClick={onClick} aria-expanded={expanded}>
    <Pencil size={16} aria-hidden="true"/>{label}
  </button>;
}
