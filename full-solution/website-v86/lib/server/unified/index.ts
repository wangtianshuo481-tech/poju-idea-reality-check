// Unified workspace entry (2026-11-12): importing this registers every /api/v2 route and every job handler.
// app/api/[[...path]]/route.ts calls handleUnified; worker/index.ts's scheduled handler calls runDueJobs.
import './cases';
import './media';
import './account';
import './explore';
import './guide';
import './reminders';
import './skills';
import './poju-reality-check';
import './sharing';
import './selves';
import './explore-selves';
import './reflib';
import './ref-catalog';
import './ref-coverage';
import './roster-curation';
import './teaching-plan';
import './faculty-shortlist';
import './japan';
import './library-shelf';
import './learning-path';
import './teaching-inbox';
export {handleUnified,routeTable} from './api';
export {runDueJobs} from './jobs';

import './student-workspace';
import './student-admissions';
import './workspace-artifacts';

import './professional-evidence';

import './usage-entitlements';
import './usage-summary';

import './workspace-context';
import './workspace-continuity';
import './workspace-source-status';

import './skill-delivery';

import './work-growth';

import './operations';
import './service-issues';

import './experience';

import './market';

import './workspace-exploration';

import './growth';
