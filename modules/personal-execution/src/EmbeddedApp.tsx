import {useEffect} from 'react';
import {HashRouter,useLocation} from 'react-router-dom';
import {App} from './App';

/** Moving inside this app does not fire `hashchange`, so the workspace around it is told. */
function Announce(){const location=useLocation();useEffect(()=>{window.dispatchEvent(new Event('hashchange'));},[location]);return null;}

/** The Employee Workspace of the signed-in person, at `#/me` of the unified workspace. */
export function EmbeddedApp({userId}:{userId:string}){return <HashRouter basename="/me"><Announce/><App userId={userId}/></HashRouter>;}
