import type { CapabilityContent } from './capability-types';

/** Discovery metadata. It is not an account grant or a tool permission. */
export interface SkillLibraryEntry {
    id: string;
    revision: string;
    name: string;
    description: string;
    category: string;
    creatorName: string;
    methods: Array<{ id: string; name: string; description: string }>;
    sourceUrl: string;
    license: string;
    rightsNotice: string;
    limits: string;
    contentHash: string;
}

/** The database scopes this deterministic content identity to owner/generation. */
export const skillLibraryPackageId = (entry: Pick<SkillLibraryEntry, 'contentHash'>): string => 'skillpack-' + entry.contentHash;

/** Confirmed text files only; no remote fetch, script installation or execution. */
export interface SkillImportInput {
    files: Array<{ path: string; text: string }>;
    sourceUrl: string;
    sourceRevision: string;
    originalAuthor: string;
    licenseLabel: string;
}

export interface SkillImportPreview {
    content: CapabilityContent;
    warnings: string[];
    blocked: boolean;
    missing: string[];
    fileNames: string[];
    contentHash: string;
}
