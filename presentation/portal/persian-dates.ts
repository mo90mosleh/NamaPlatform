/** Shared Persian-calendar dates. Storage uses YYYY-MM-DD (Gregorian ISO); the UI is Jalali. */
const formatter=new Intl.DateTimeFormat('en-US-u-ca-persian',{
 year:'numeric',month:'numeric',day:'numeric',timeZone:'UTC'
});
type JalaliDate={year:number;month:number;day:number};
const pad=(n:number)=>String(n).padStart(2,'0');
export function normalizePersianDigits(value:string):string{
 return value.replace(/[۰-۹]/g,ch=>String(ch.charCodeAt(0)-1776)).replace(/[٠-٩]/g,ch=>String(ch.charCodeAt(0)-1632));
}
function jalaliParts(iso:string):JalaliDate|null{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return null;
 const timestamp=Date.parse(iso+'T12:00:00Z');
 if(!Number.isFinite(timestamp))return null;
 const parts=formatter.formatToParts(new Date(timestamp));
 const get=(name:string)=>Number(parts.find(p=>p.type===name)?.value);
 const year=get('year'),month=get('month'),day=get('day');
 if(![year,month,day].every(Number.isInteger))return null;
 return{year,month,day};
}
const order=(a:JalaliDate,b:JalaliDate)=>a.year-b.year||a.month-b.month||a.day-b.day;
const isoAt=(stamp:number)=>new Date(stamp).toISOString().slice(0,10);
export function jalaliToIso(year:number,month:number,day:number):string|null{
 if(!Number.isInteger(year)||year<1200||year>1700||!Number.isInteger(month)||month<1||month>12||!Number.isInteger(day)||day<1||day>31)return null;
 // Binary search Gregorian UTC days using ICU's Persian calendar, including leap years.
 let lo=Math.round(Date.UTC(year+620,0,1)/86400000);
 let hi=Math.round(Date.UTC(year+623,0,1)/86400000);
 const desired={year,month,day};
 while(lo<=hi){
  const mid=Math.floor((lo+hi)/2),iso=isoAt(mid*86400000),actual=jalaliParts(iso);
  if(!actual)return null;
  const compare=order(actual,desired);
  if(compare===0)return iso;
  if(compare<0)lo=mid+1;else hi=mid-1;
 }
 return null;
}
export function isoToJalaliInput(iso:string):string{
 const parts=jalaliParts(iso);
 if(!parts)return'';
 return (parts.year+'/'+pad(parts.month)+'/'+pad(parts.day)).replace(/\d/g,ch=>String.fromCharCode(ch.charCodeAt(0)+1728));
}
export function jalaliInputToIso(value:string):string|null{
 const normalized=normalizePersianDigits(value).trim().replace(/\s+/g,'');
 const match=/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/.exec(normalized);
 if(!match)return null;
 return jalaliToIso(Number(match[1]),Number(match[2]),Number(match[3]));
}
