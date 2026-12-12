import {useEffect,useState} from 'react';
import {DashboardSlideshow} from './DashboardWidgets';
import {commercialPublicModules} from './commercial-api';
import {Login} from './Login';
import namamark from './assets/nama-wordmark.png';
import './demo-login.css';

export function CommercialLogin({refresh,error}: {refresh:()=>Promise<void>;error:string}) {
  const [modules,setModules]=useState<string[]>([]);
  useEffect(()=>{
    let active:AbortController|undefined;
    const refreshModules=()=>{
      if(active)return;
      const request=new AbortController();
      active=request;
      const timeout=window.setTimeout(()=>request.abort(),4000);
      void commercialPublicModules(request.signal).then(result=>{
        if(active===request)setModules(result);
      }).catch(()=>{
        if(active===request)setModules([]);
      }).finally(()=>{
        window.clearTimeout(timeout);
        if(active===request)active=undefined;
      });
    };
    refreshModules();
    const timer=window.setInterval(refreshModules,15000);
    window.addEventListener('focus',refreshModules);
    return ()=>{
      const request=active;
      active=undefined;
      request?.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus',refreshModules);
    };
  },[]);
  return <main className={'demo-login-page commercial-login'+(modules.length?'':' commercial-login-single')} dir="rtl">
    <div className="demo-login-form">
      <div className="demo-login-logos"><img src={namamark} alt="نما"/></div>
      {error&&<p role="alert">{error}</p>}
      <Login refresh={refresh}/>
    </div>
    <DashboardSlideshow publicModules={modules} linkToModules={false}/>
  </main>;
}
