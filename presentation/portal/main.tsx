import '@xyflow/react/dist/style.css';
import{GuidedTour}from'./GuidedTour';
import{lazy,Suspense}from'react';
import{createRoot}from'react-dom/client';import{App}from'./App';
const Feedback=lazy(()=>import('../feedback/Feedback').then(m=>({default:m.Feedback})));

const config = window.__PORTAL_CONFIG__;
const feedbackTool = config.feedbackEnabled === false
  ? null
  : <Suspense fallback={null}><Feedback/></Suspense>;

createRoot(document.getElementById('app')!).render(<App feedback={config.demoManagement || config.commercial ? feedbackTool : null}/>);
const feedbackMount = document.createElement('div');
feedbackMount.id = 'feedback-mount';
document.body.append(feedbackMount);
createRoot(feedbackMount).render(<>{!config.commercial && !config.demoManagement && feedbackTool}{!config.commercial&&<GuidedTour/>}</>);

import './workspace-frame.css';

import './mobile-workspaces.css';
import './adaptive-layout.css';

import './account-lifecycle.css';
