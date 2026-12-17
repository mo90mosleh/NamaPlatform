import {mayViewOkr,mayViewReports} from '../demo-access'
import {demoKpiV110} from '../demo-kpi-v110'
import type {Access,Module} from './tasks'
function capabilities(data:Data):Access{
 const demo=!!window.__PORTAL_CONFIG__.demoManagement
 const modules=new Set<Module>(['home','chart','kpi','process','documents','management'])
 if(mayViewOkr(data))modules.add('okr')
 if(demo&&mayViewReports(data))modules.add('reports')
 return {demo,admin:data.user.role==='ADMIN',modern:demoKpiV110(),modules}
}
import{createContext,useContext,useMemo,useState,type ReactNode,useEffect}from'react';import type{Data}from'../types';import type{AllowedData,EntityRef,PageContext}from'./types';import{allowedKnowledge,resolveContext}from'./context';
type ContextValue={access:Access;data:AllowedData;context:PageContext;publishSelection:(path:string,entity:EntityRef|null)=>void;requestSelection:(path:string,entity:EntityRef)=>void;consumeSelection:(nonce:number)=>void;requested:{path:string;entity:EntityRef;nonce:number}|null};
const Context=createContext<ContextValue|null>(null);
export function PageContextProvider({data,path,children}:{data:Data;path:string;children:ReactNode}){const[requested,setRequested]=useState<{path:string;entity:EntityRef;nonce:number}|null>(null),[selected,setSelected]=useState<{path:string;entity:EntityRef|null}>({path:'',entity:null}),knowledge=useMemo(()=>allowedKnowledge(data),[data]),value=useMemo(()=>({data:knowledge,access:capabilities(data),requested,consumeSelection:(nonce:number)=>setRequested(old=>old?.nonce===nonce?null:old),requestSelection:(target:string,entity:EntityRef)=>setRequested(old=>({path:target,entity,nonce:(old?.nonce??0)+1})),context:resolveContext(knowledge,path,selected.path===path?selected.entity:null,data.dataSource??'unspecified'),publishSelection:(selectionPath:string,entity:EntityRef|null)=>setSelected(old=>old.path===selectionPath&&old.entity?.id===entity?.id&&old.entity?.kind===entity?.kind?old:{path:selectionPath,entity})}),[knowledge,path,selected,data.dataSource,requested]);return <Context.Provider value={value}>{children}</Context.Provider>;}
export function usePageContext(){const c=useContext(Context);if(!c)throw Error('PageContextProvider is required');return c;}
export function usePageSelection(path:string,entity:EntityRef|null){const{publishSelection}=usePageContext();useEffect(()=>{publishSelection(path,entity);},[path,entity?.kind,entity?.id]);}

export function useRequestedSelection(path:string,handler:(entity:EntityRef)=>void){const{requested,consumeSelection}=usePageContext();useEffect(()=>{if(requested?.path===path){handler(requested.entity);consumeSelection(requested.nonce);}},[path,requested?.nonce]);}
