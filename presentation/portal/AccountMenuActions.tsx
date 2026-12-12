import {useContext} from 'react';
import {CommercialPasswordAction} from './CommercialAccounts';
import {AvailabilityContext,useAvailability} from './AvailabilityContext';
import {FileText,LogOut} from 'lucide-react';
import {AccountPasswordAction} from './AccountSecurity';
import {config} from './api';
import {signOut} from './auth';
import {Link,errorMessage,go} from './ui';

type Props={email:string;close:()=>void;onDemoMode?:(active:boolean)=>void};

export function AccountMenuActions({email,close,onDemoMode}:Props){
 const availability=useAvailability();
 const accountProvider=useContext(AvailabilityContext)?.data?.accountProvider===true;
 async function logout(){
   close();
   if(onDemoMode){onDemoMode(false);return;}
   try{await signOut();go('/dashboard');location.reload();}
   catch(error){alert(errorMessage(error));}
 }
 const label=<><LogOut size={17}/><span>خروج از حساب</span></>;
 return <div className="account-menu-actions">
   {availability.canView('documents')&&<div onClick={close}><Link to="/documents" className="text-button"><FileText size={17}/><span>مستندات</span></Link></div>}
   {config.commercial?<CommercialPasswordAction enabled={accountProvider}/>:<AccountPasswordAction/>}
   {onDemoMode||(config.authEnabled&&email)?<button type="button" className="text-button" onClick={logout}>{label}</button>:
    !config.authEnabled&&config.mode==='private'?<form method="post" action="/logout"><button className="text-button">{label}</button></form>:null}
 </div>;
}
