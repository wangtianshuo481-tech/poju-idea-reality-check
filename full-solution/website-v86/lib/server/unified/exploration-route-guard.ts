import {addRoutes as registerRoutes,type Route} from './api';
// Includes talk, reports, attachments and packages. Cancel and metadata recovery remain reachable.
export function addExplorationRoutes(routes:Route[]){registerRoutes(routes.map(route=>({...route,handler:async(c,r)=>{if(route.path.startsWith('/explorations/')&&r.params.id&&route.path!=='/explorations/:id/cancel')await(await import('./workspace-exploration')).assertWorkspaceExploreReadable(c,r.params.id);return route.handler(c,r);}})));}
