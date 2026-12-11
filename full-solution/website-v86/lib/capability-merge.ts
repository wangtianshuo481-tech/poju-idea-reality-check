import type { CapabilityDependency, CapabilityMethod } from './capability-types';

export const CAPABILITY_MERGE_LABELS: Record<keyof CapabilityMethod, string> = {
    id: '保留的子能力标识', name: '名称', description: '用途说明', appliesTo: '适用范围',
    inputs: '必要条件与材料', steps: '判断与处理步骤', output: '交付成果', limits: '限制与停止条件',
    sourceIds: '关联材料', dependencies: '工具依赖', needsUserMaterial: '必须选择本轮材料'
};
export type CapabilityMergeField = Exclude<keyof CapabilityMethod, 'id'>;
export const CAPABILITY_MERGE_TEXT_LIMITS = { name: 60, description: 600, appliesTo: 600, inputs: 600, output: 800, limits: 800 } as const;
export interface CapabilityMergePreview {
    left: CapabilityMethod;
    right: CapabilityMethod;
    candidate: CapabilityMethod;
    reviewFields: CapabilityMergeField[];
}
export interface CapabilityMergeIssue { field: keyof CapabilityMethod; message: string }
const deps: CapabilityDependency[] = ['conversation', 'selected_text', 'web_search', 'image', 'audio', 'schedule'];
const union = <T,>(a: readonly T[], b: readonly T[]) => [...new Set([...a, ...b])];
const copied = (m: CapabilityMethod): CapabilityMethod => ({ ...m, steps: [...m.steps], sourceIds: [...m.sourceIds], dependencies: [...m.dependencies] });

/** No IO, model call or semantic conflict judgement. Both exact inputs remain in the preview. */
export function createCapabilityMerge(left: CapabilityMethod, right: CapabilityMethod): CapabilityMergePreview {
    const combine = (field: 'description' | 'appliesTo' | 'inputs' | 'output' | 'limits') => {
        if (left[field] === right[field]) return left[field];
        if (!left[field]) return right[field];
        if (!right[field]) return left[field];
        return `【${left.name || '上一项'}】\n${left[field]}\n【${right.name || '后一项'}】\n${right[field]}`;
    };
    const candidate: CapabilityMethod = {
        id: left.id,
        name: left.name === right.name ? left.name : [left.name, right.name].filter(Boolean).join(' / '),
        description: combine('description'), appliesTo: combine('appliesTo'), inputs: combine('inputs'),
        steps: JSON.stringify(left.steps) === JSON.stringify(right.steps) ? [...left.steps] : [...left.steps, ...right.steps], output: combine('output'), limits: combine('limits'),
        sourceIds: union(left.sourceIds, right.sourceIds), dependencies: union(left.dependencies, right.dependencies),
        needsUserMaterial: left.needsUserMaterial || right.needsUserMaterial
    };
    const reviewFields = (Object.keys(CAPABILITY_MERGE_LABELS) as (keyof CapabilityMethod)[])
        .filter((field): field is CapabilityMergeField => field !== 'id' && JSON.stringify(left[field]) !== JSON.stringify(right[field]));
    return { left: copied(left), right: copied(right), candidate, reviewFields };
}

/** Mirrors the existing strict method limits; it does not weaken server validation. */
export function checkCapabilityMerge(candidate: CapabilityMethod, required: readonly CapabilityMergeField[], reviewed: readonly CapabilityMergeField[] = []): CapabilityMergeIssue[] {
    const issues: CapabilityMergeIssue[] = [];
    const add = (field: keyof CapabilityMethod, message: string) => issues.push({ field, message });
    if (!/^[\w-]{1,100}$/.test(candidate.id)) add('id', '子能力标识无效，未合并。');
    for (const [field, limit] of Object.entries(CAPABILITY_MERGE_TEXT_LIMITS) as [keyof typeof CAPABILITY_MERGE_TEXT_LIMITS, number][]) {
        const value = candidate[field];
        if (typeof value !== 'string' || !value.trim()) add(field, `${CAPABILITY_MERGE_LABELS[field]}不能为空。`);
        else if (value.trim().length > limit) add(field, `${CAPABILITY_MERGE_LABELS[field]}超过${limit}字，请核对后精简；原句未截断。`);
    }
    if (!Array.isArray(candidate.steps) || candidate.steps.length < 1 || candidate.steps.length > 8 || candidate.steps.some(x => typeof x !== 'string' || !x.trim() || x.trim().length > 500)) add('steps', '步骤须为1—8项，每项1—500字；原步骤未截断。');
    if (!Array.isArray(candidate.sourceIds) || candidate.sourceIds.length > 8 || candidate.sourceIds.some(x => !/^[\w-]{1,100}$/.test(x)) || new Set(candidate.sourceIds).size !== candidate.sourceIds.length) add('sourceIds', '关联材料须为最多8个不重复的原有标识；请取消后核对原项。');
    if (!Array.isArray(candidate.dependencies) || candidate.dependencies.length < 1 || candidate.dependencies.length > 6 || candidate.dependencies.some(x => !deps.includes(x)) || new Set(candidate.dependencies).size !== candidate.dependencies.length) add('dependencies', '请保留1—6项有效且不重复的工具依赖。');
    if (typeof candidate.needsUserMaterial !== 'boolean') add('needsUserMaterial', '本轮材料要求无效。');
    for (const field of required) if (!reviewed.includes(field)) add(field, `请核对双方的${CAPABILITY_MERGE_LABELS[field]}并明确确认差异。`);
    return issues;
}
