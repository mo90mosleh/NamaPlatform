import {isoToJalaliInput, jalaliToIso, jalaliInputToIso, normalizePersianDigits} from '../persian-dates';
export {isoToJalaliInput, jalaliToIso, jalaliInputToIso, normalizePersianDigits} from '../persian-dates';

export type CycleDateSuggestion={start:string;end:string;startDate:string;endDate:string};
const isoAt=(stamp:number)=>new Date(stamp).toISOString().slice(0,10);
function dayBefore(iso:string):string{
 return isoAt(Date.parse(iso+'T00:00:00Z')-86400000);
}
const normalizedSeason=(input:string):number|null=>{
 const title=input.replace(/ي/g,'ی').replace(/ك/g,'ک');
 if(/بهار/.test(title))return 1;
 if(/تابستان/.test(title))return 4;
 if(/پاییز|پائيز|پاييز/.test(title))return 7;
 if(/زمستان/.test(title))return 10;
 return null;
};
export function suggestCycleDates(title:string):CycleDateSuggestion|null{
 const value=normalizePersianDigits(title).replace(/\u200c/g,' ').trim();
 const yearMatch=/(?<!\d)(1[34-6]\d{2})(?!\d)/.exec(value);
 if(!yearMatch)return null;
 const year=Number(yearMatch[1]),season=normalizedSeason(value);
 const annual=/(?:سالانه|سال|سال مالی|annual)/i.test(value)||/^\s*1[34-6]\d{2}\s*$/.test(value);
 if(season===null&&!annual)return null;
 const start=jalaliToIso(year,season??1,1);
 const next=season===null?jalaliToIso(year+1,1,1):
   season===10?jalaliToIso(year+1,1,1):jalaliToIso(year,season+3,1);
 if(!start||!next)return null;
 const end=dayBefore(next);
 return{start:isoToJalaliInput(start),end:isoToJalaliInput(end),startDate:start,endDate:end};
}
export function validateCycleRange(startText:string,endText:string):{startDate:string;endDate:string}{
 const startDate=jalaliInputToIso(startText),endDate=jalaliInputToIso(endText);
 if(!startDate)throw Error('تاریخ شروع معتبر نیست. آن را به شکل ۱۴۰۶/۰۱/۰۱ وارد کنید.');
 if(!endDate)throw Error('تاریخ پایان معتبر نیست یا روز ماه وجود ندارد.');
 if(endDate<startDate)throw Error('تاریخ پایان باید هم‌زمان یا بعد از تاریخ شروع باشد.');
 return{startDate,endDate};
}
