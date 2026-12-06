import {Pencil} from 'lucide-react';

export function EditAction({label, onClick, expanded, tour, icon:Icon=Pencil, secondary=false}: {label: string; onClick: () => void; expanded?: boolean; icon?: typeof Pencil; secondary?:boolean; tour?:string}) {
  return <button data-tour={tour} type="button" className={(secondary?'secondary':'primary')+' section-edit-action'} onClick={onClick} aria-expanded={expanded}>
    <Icon size={16} aria-hidden="true"/>{label}
  </button>;
}
