"""Original, deterministic stage/milestone research prototype; Python stdlib only.

All supplied examples are synthetic. Predicates, evidence truth, stage usefulness,
weights and their semantic independence are NOT certified by this program.
"""
from __future__ import annotations

from dataclasses import dataclass, asdict
from datetime import date
from fractions import Fraction
import hashlib
import json
import math
import sys
from typing import Iterable


def number(value, *, lo=0.0, hi=100.0):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError('expected a real number, not bool/string')
    if not math.isfinite(value) or value < lo or value > hi:
        raise ValueError('number outside finite permitted range')
    return float(value)


def identity(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError('nonempty identity/description required')
    return value


def version(value):
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise ValueError('version must be a positive integer')
    return value


def day(value):
    if not isinstance(value, str):
        raise ValueError('ISO date required')
    try:
        out = date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError('ISO date required') from exc
    if out.isoformat() != value:
        raise ValueError('canonical YYYY-MM-DD date required')
    return out


def digest(value):
    payload = json.dumps(asdict(value), sort_keys=True, ensure_ascii=False,
                         separators=(',', ':'), allow_nan=False)
    return hashlib.sha256(payload.encode('utf-8')).hexdigest()


@dataclass(frozen=True)
class BudgetNode:
    node_id: str
    local_weight: float
    leaf_id: str | None = None
    children: tuple['BudgetNode', ...] = ()

    def __post_init__(self):
        identity(self.node_id)
        number(self.local_weight, lo=0, hi=1)
        if not isinstance(self.children, tuple) or any(not isinstance(x, BudgetNode) for x in self.children):
            raise ValueError('budget children must be an immutable tuple')
        if self.leaf_id is not None:
            identity(self.leaf_id)
        if (self.leaf_id is None) == (not self.children):
            raise ValueError('a node is a leaf or an internal group, never both/neither')


def flatten_budget(root: BudgetNode) -> dict[str, float]:
    """Multiply sibling-local shares; changing a group's item count adds no budget."""
    if not isinstance(root, BudgetNode) or not math.isclose(root.local_weight, 1, abs_tol=1e-12, rel_tol=0):
        raise ValueError('root budget must equal one')
    node_ids, internal_ids, leaves = set(), set(), {}

    def visit(node, parent):
        if node.node_id in node_ids:
            raise ValueError('duplicate node identity')
        node_ids.add(node.node_id)
        amount = parent * node.local_weight
        if node.leaf_id is not None:
            if node.leaf_id in leaves:
                raise ValueError('same milestone/criterion is counted twice')
            leaves[node.leaf_id] = amount
        else:
            internal_ids.add(node.node_id)
            total = math.fsum(x.local_weight for x in node.children)
            if not math.isclose(total, 1, abs_tol=1e-12, rel_tol=0):
                raise ValueError('sibling weights must sum to one')
            for child in node.children:
                # Roundoff correction of the already-validated full budget only;
                # never remove missing evidence or change its denominator.
                visit(child, amount / total)
    visit(root, 1)
    if set(leaves) & internal_ids:
        raise ValueError('parent aggregate cannot also appear as an input leaf')
    return leaves


def exact_budget(root: BudgetNode) -> dict[str, Fraction]:
    """Preserve every positive declared share, including nested float underflow.

    Fractions use the decimal spelling of each supplied finite number, not an
    invented precision. They cannot recover information lost before input.
    Existing validation of identities and sibling budgets remains in force.
    """
    flatten_budget(root)
    leaves={}
    def visit(node,amount):
        if node.leaf_id is not None:
            leaves[node.leaf_id]=amount
        else:
            shares=[Fraction(str(x.local_weight)) for x in node.children]
            total=sum(shares)
            for child,share in zip(node.children,shares):visit(child,amount*share/total)
    visit(root,Fraction(1))
    return leaves


@dataclass(frozen=True)
class Predicate:
    predicate_id: str
    description: str
    evidence_rule: str
    task_condition: str
    support_policy: str
    subject: str  # person / system / shared / environment; never inferred from output
    required: bool = False

    def __post_init__(self):
        for value in (self.predicate_id, self.description, self.evidence_rule,
                      self.task_condition, self.support_policy):
            identity(value)
        if self.subject not in {'person', 'system', 'shared', 'environment'}:
            raise ValueError('explicit subject required')
        if type(self.required) is not bool:
            raise ValueError('required flag must be bool')


@dataclass(frozen=True)
class Baseline:
    snapshot_id: str
    captured_on: str
    facts: tuple[str, ...]

    def __post_init__(self):
        identity(self.snapshot_id)
        day(self.captured_on)
        if not isinstance(self.facts, tuple) or not self.facts:
            raise ValueError('immutable baseline description required')
        for fact in self.facts:
            identity(fact)


@dataclass(frozen=True)
class StageSpec:
    goal_id: str
    stage_id: str
    spec_version: int
    strategy_version: int
    title: str
    window_id: str
    starts_on: str
    ends_on: str
    success_criteria: tuple[Predicate, ...]
    hard_gates: tuple[Predicate, ...]
    budget: BudgetNode
    required_level: float
    baseline: Baseline
    hard_gates_reviewed: bool = False
    value_interpretation: str = 'frozen criterion-budget completion; not probability, ability or life value'

    def __post_init__(self):
        for value in (self.goal_id, self.stage_id, self.title, self.window_id, self.value_interpretation):
            identity(value)
        version(self.spec_version)
        version(self.strategy_version)
        if day(self.starts_on) > day(self.ends_on):
            raise ValueError('stage window reversed')
        if not isinstance(self.baseline, Baseline):
            raise ValueError('frozen baseline required')
        if type(self.hard_gates_reviewed) is not bool:
            raise ValueError('hard gate review flag must be actual bool')
        if day(self.baseline.captured_on) > day(self.starts_on):
            raise ValueError('baseline must exist by stage start')
        for items in (self.success_criteria, self.hard_gates):
            if not isinstance(items, tuple) or any(not isinstance(x, Predicate) for x in items):
                raise ValueError('immutable predicate tuple required')
        if not self.success_criteria:
            raise ValueError('at least one explicit success criterion required')
        all_ids = [x.predicate_id for x in self.success_criteria + self.hard_gates]
        if len(set(all_ids)) != len(all_ids):
            raise ValueError('predicate identities overlap')
        if set(flatten_budget(self.budget)) != {x.predicate_id for x in self.success_criteria}:
            raise ValueError('budget must contain exactly this frozen success criterion set')
        number(self.required_level)

    @property
    def frame(self):
        return digest(self)


@dataclass(frozen=True)
class Observation:
    goal_id: str
    stage_id: str
    spec_version: int
    strategy_version: int
    window_id: str
    predicate_id: str
    status: str
    value: bool | None
    observed_on: str | None = None
    known_on: str | None = None
    evidence_ids: tuple[str, ...] = ()

    def __post_init__(self):
        for value in (self.goal_id, self.stage_id, self.window_id, self.predicate_id):
            identity(value)
        version(self.spec_version)
        version(self.strategy_version)
        if self.status not in {'observed', 'unknown', 'pending', 'not_observed'}:
            raise ValueError('invalid observation status; applicability changes need a new spec')
        if not isinstance(self.evidence_ids, tuple) or len(set(self.evidence_ids)) != len(self.evidence_ids):
            raise ValueError('immutable unique evidence identities required')
        if self.status == 'observed':
            if type(self.value) is not bool or not self.evidence_ids:
                raise ValueError('observed predicates require actual bool and evidence')
            for evidence in self.evidence_ids:
                identity(evidence)
            if self.observed_on is None or self.known_on is None:
                raise ValueError('observed predicates need event and knowledge dates')
            if day(self.observed_on) > day(self.known_on):
                raise ValueError('outcome cannot be known before it happened')
        elif self.value is not None:
            raise ValueError('unobserved status cannot carry an observed value')


def conjunction(values: Iterable[bool | None]) -> bool | None:
    values = tuple(values)
    if False in values:
        return False
    return None if None in values else True


@dataclass(frozen=True)
class StageReport:
    goal_id: str
    stage_id: str
    spec_version: int
    strategy_version: int
    spec_digest: str
    as_of: str
    criterion_status: tuple[tuple[str, bool | None], ...]
    gate_status: tuple[tuple[str, bool | None], ...]
    lower_bound: float
    upper_bound: float
    point_score: float | None
    coverage_weight: float
    required_level: float
    target_achieved: bool | None
    full_completion: bool | None
    threshold_gap_lower: float
    threshold_gap_upper: float
    claims_success_probability: bool = False
    claims_user_capability: bool = False
    claims_overall_goal_achievement: bool = False
    interpretation: str = 'conditional, fixed-budget stage progress; bounds are not confidence intervals'


def evaluate_stage(spec: StageSpec, observations: tuple[Observation, ...], *, as_of: str) -> StageReport:
    """Evaluate declared predicates; no source-entailment or real-world truth certification."""
    cutoff = day(as_of)
    if spec.hard_gates_reviewed is not True:
        raise ValueError('hard gates must be explicitly reviewed, including an empty gate set')
    if cutoff < day(spec.starts_on):
        raise ValueError('cannot report an as-yet-unstarted stage')
    if not isinstance(observations, tuple):
        raise ValueError('immutable observation batch required')
    predicates = {x.predicate_id for x in spec.success_criteria + spec.hard_gates}
    state = {}
    for observation in observations:
        if not isinstance(observation, Observation):
            raise ValueError('typed observation required')
        expected = (spec.goal_id, spec.stage_id, spec.spec_version, spec.strategy_version, spec.window_id)
        actual = (observation.goal_id, observation.stage_id, observation.spec_version,
                  observation.strategy_version, observation.window_id)
        if expected != actual:
            raise ValueError('stale or different goal/stage/spec/strategy/window observation')
        if observation.predicate_id not in predicates or observation.predicate_id in state:
            raise ValueError('unknown or duplicate predicate observation; resolve explicitly')
        if observation.status == 'observed':
            event_day, knowledge_day = day(observation.observed_on), day(observation.known_on)
            if not day(spec.starts_on) <= event_day <= day(spec.ends_on):
                raise ValueError('observation event outside frozen window')
            if knowledge_day > cutoff:
                raise ValueError('future knowledge cannot enter this as-of evaluation')
            state[observation.predicate_id] = observation.value
        else:
            state[observation.predicate_id] = None
    weights = exact_budget(spec.budget)
    lower_exact = 100 * sum(weights[x.predicate_id] for x in spec.success_criteria
                            if state.get(x.predicate_id) is True)
    missing_exact = sum(weights[x.predicate_id] for x in spec.success_criteria
                        if state.get(x.predicate_id) is None)
    lower_raw,missing=float(lower_exact),float(missing_exact)
    positive_unknown = any(weights[x.predicate_id] > 0 and state.get(x.predicate_id) is None
                           for x in spec.success_criteria)
    upper_exact = lower_exact + 100 * missing_exact
    upper_raw = float(upper_exact)
    lower, upper = round(lower_raw, 10), round(upper_raw, 10)
    point = None if positive_unknown else lower
    gate_values = tuple(state.get(x.predicate_id) for x in spec.hard_gates)
    required_values = tuple(state.get(x.predicate_id) for x in spec.success_criteria if x.required)
    # Display rounding cannot erase an epistemic unknown, however small its budget.
    required_exact=Fraction(str(spec.required_level))
    threshold = True if lower_exact >= required_exact else False if upper_exact < required_exact else None
    complete = conjunction(state.get(x.predicate_id) for x in spec.success_criteria
                           if weights[x.predicate_id] > 0)
    return StageReport(spec.goal_id, spec.stage_id, spec.spec_version, spec.strategy_version,
                       spec.frame, as_of,
                       tuple((x.predicate_id, state.get(x.predicate_id)) for x in spec.success_criteria),
                       tuple((x.predicate_id, state.get(x.predicate_id)) for x in spec.hard_gates),
                       lower, upper, point, round(1-missing, 10), spec.required_level,
                       conjunction((threshold,) + required_values + gate_values),
                       conjunction((complete,) + required_values + gate_values),
                       round(max(0, spec.required_level-upper), 10),
                       round(max(0, spec.required_level-lower), 10))


def compare_stage_reports(before: StageReport, after: StageReport) -> dict:
    if (before.goal_id, before.stage_id, before.spec_digest) != (after.goal_id, after.stage_id, after.spec_digest):
        raise ValueError('different denominators/targets/specs cannot be ranked or subtracted')
    if day(after.as_of) < day(before.as_of):
        raise ValueError('comparison dates reversed')
    return {'change_percentage_points': None if before.point_score is None or after.point_score is None
            else round(after.point_score-before.point_score, 10),
            'scope': 'same frozen criterion budget only; not causal effect, probability or ability growth'}


def next_requirements(spec: StageSpec, report: StageReport) -> dict:
    if report.spec_digest != spec.frame:
        raise ValueError('stale report cannot drive next actions')
    if report.target_achieved is True:
        return {'needs': [], 'threshold_gap': [0,0],
                'reason': 'agreed stage target is sufficient; no automatic demand to maximize score'}
    state = dict(report.criterion_status + report.gate_status)
    needs = []
    for predicate in spec.hard_gates + tuple(x for x in spec.success_criteria if x.required):
        if state[predicate.predicate_id] is not True:
            needs.append({'predicate_id':predicate.predicate_id,
                          'kind':'verify' if state[predicate.predicate_id] is None else 'establish',
                          'reason':'hard gate or explicitly required condition'})
    # Recommendation decisions use the same exact declared budget as scoring.
    # The rounded display may be 100 while a positive-weight item is unknown.
    weights = exact_budget(spec.budget)
    lower_exact = 100 * sum(weights[x.predicate_id] for x in spec.success_criteria
                            if state[x.predicate_id] is True)
    if lower_exact < Fraction(str(spec.required_level)):
        existing = {x['predicate_id'] for x in needs}
        for predicate in spec.success_criteria:
            if (weights[predicate.predicate_id] > 0
                    and predicate.predicate_id not in existing
                    and state[predicate.predicate_id] is not True):
                needs.append({'predicate_id':predicate.predicate_id,
                              'kind':'verify' if state[predicate.predicate_id] is None else 'fulfil',
                              'reason':'unmet/unknown criterion within frozen budget'})
    return {'needs': needs, 'threshold_gap':[report.threshold_gap_lower,report.threshold_gap_upper],
            'reason':'requirements, not a predicted gain or generated action recommendation'}


class StageLedger:
    """In-memory append-only research journal, not durable authorization infrastructure."""
    def __init__(self):
        self._specs: tuple[StageSpec, ...] = ()
        self._reports: tuple[StageReport, ...] = ()

    @property
    def specs(self):
        return self._specs

    @property
    def reports(self):
        return self._reports

    def append_spec(self, spec: StageSpec, *, previous_digest: str | None = None):
        if self._specs:
            old = self._specs[-1]
            if (old.goal_id,old.stage_id) != (spec.goal_id,spec.stage_id):
                raise ValueError('one ledger is one stage identity')
            if previous_digest != old.frame or spec.spec_version != old.spec_version+1:
                raise ValueError('revision must reference latest exact digest and next version')
            if spec.strategy_version < old.strategy_version:
                raise ValueError('strategy version cannot go backwards')
        elif spec.spec_version != 1 or previous_digest is not None:
            raise ValueError('journal begins at explicit version one')
        self._specs += (spec,)

    def record_current(self, observations: tuple[Observation, ...], *, as_of: str):
        if not self._specs:
            raise ValueError('no registered stage')
        report = evaluate_stage(self._specs[-1], observations, as_of=as_of)
        self._reports += (report,)
        return report


@dataclass(frozen=True)
class PlanSpec:
    goal_id: str
    plan_id: str
    plan_version: int
    budget: BudgetNode
    stage_frames: tuple[tuple[str, str], ...]
    interpretation: str = 'fixed milestone-budget progress; not magnitude of life change or success chance'

    def __post_init__(self):
        identity(self.goal_id)
        identity(self.plan_id)
        version(self.plan_version)
        if not isinstance(self.stage_frames, tuple) or any(not isinstance(x,tuple) or len(x)!=2 for x in self.stage_frames):
            raise ValueError('immutable stage/frame pairs required')
        for stage_id, frame in self.stage_frames:
            identity(stage_id)
            if not isinstance(frame,str) or len(frame)!=64 or any(c not in '0123456789abcdef' for c in frame):
                raise ValueError('actual frozen stage digest required')
        if len(dict(self.stage_frames)) != len(self.stage_frames):
            raise ValueError('duplicate stage identity')
        if set(flatten_budget(self.budget)) != set(dict(self.stage_frames)):
            raise ValueError('budget must exactly match registered stage frames')


def evaluate_plan(spec: PlanSpec, reports: tuple[StageReport, ...], *, as_of: str | None = None) -> dict:
    """Credit only achievement of each pre-agreed stage target, once per stage."""
    if not isinstance(reports,tuple) or any(not isinstance(x,StageReport) for x in reports):
        raise ValueError('immutable typed report batch required')
    report_dates = {r.as_of for r in reports}
    if as_of is None:
        if len(report_dates)!=1:
            raise ValueError('use one explicit common as-of date; do not mix dated snapshots')
        as_of = next(iter(report_dates))
    day(as_of)
    if any(report.as_of!=as_of for report in reports):
        raise ValueError('all plan inputs must be reevaluated at the same explicit as-of date')
    frames, weights, seen = dict(spec.stage_frames), exact_budget(spec.budget), {}
    for report in reports:
        if report.goal_id != spec.goal_id or frames.get(report.stage_id) != report.spec_digest:
            raise ValueError('unregistered stage/version/goal cannot enter plan')
        if report.stage_id in seen:
            raise ValueError('one resolved report per stage required; repeated stages do not add progress')
        seen[report.stage_id] = report
    lower = sum(100*weights[k] for k,v in seen.items() if v.target_achieved is True)
    unknown = sum(weights[k] for k in weights if k not in seen or seen[k].target_achieved is None)
    positive_unknown = any(weights[k] > 0 and (k not in seen or seen[k].target_achieved is None)
                           for k in weights)
    upper = lower + 100*unknown
    return {'goal_id':spec.goal_id,'plan_id':spec.plan_id,'plan_version':spec.plan_version,'as_of':as_of,
            'plan_digest':digest(spec),'lower_bound':round(float(lower),10),'upper_bound':round(float(upper),10),
            'point_progress':None if positive_unknown else round(float(lower),10),
            'all_budgeted_targets_achieved': all(k in seen and seen[k].target_achieved is True for k in weights),
            'claims_real_world_goal_outcome':False,'claims_user_capability':False,
            'claims_success_probability':False,
            'interpretation':spec.interpretation,
            'restriction':'no direct sum/rank of separate stage percentages; only this frozen budget mapping'}


def gap_closure(*, baseline, current, target, scale: str, direction: str) -> dict:
    """Close an explicitly interpretable metric gap; NOT for ordinal labels.

    A caller's scale declaration is a design assumption, not proof of an interval
    scale. This scalar function never certifies any stage's other requirements.
    """
    if scale not in {'interval', 'ratio'} or direction not in {'increase', 'decrease'}:
        raise ValueError('explicit interval/ratio scale and goal direction required')
    raw = {'baseline':baseline,'current':current,'target':target}
    for value in raw.values():
        if value is not None:
            if isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value):
                raise ValueError('raw metric must be a finite number or unknown')
    base = {**raw,'scale':scale,'direction':direction,
            'claims_stage_completion':False,'claims_probability':False,
            'interpretation':'single declared metric only; preserve raw values; not parent-plan contribution'}
    if any(value is None for value in raw.values()):
        return {**base,'status':'unknown','gap_closure':None,'target_satisfied':None,
                'initial_gap':None,'current_remaining_gap':None}
    sign = 1 if direction=='increase' else -1
    initial_gap = sign*(target-baseline)
    remaining = max(0,sign*(target-current))
    satisfied = remaining==0
    if initial_gap<=0:
        return {**base,'status':'already_sufficient_at_baseline' if satisfied else 'no_initial_gap_currently_not_sufficient',
                'gap_closure':None,'target_satisfied':satisfied,
                'initial_gap':0,'current_remaining_gap':remaining,
                'note':'no original gap to divide by; do not invent improvement or divide by zero'}
    fraction = max(0,min(1,sign*(current-baseline)/initial_gap))
    return {**base,'status':'measured','gap_closure':round(fraction*100,10),
            'target_satisfied':satisfied,'initial_gap':initial_gap,'current_remaining_gap':remaining}


def stage_from_dict(data: dict) -> StageSpec:
    """Explicit JSON boundary; no file/network access or implicit material scan."""
    data = dict(data)
    def tree(item):
        value = dict(item)
        value['children'] = tuple(tree(x) for x in value.get('children',()))
        return BudgetNode(**value)
    data['budget'] = tree(data['budget'])
    data['success_criteria'] = tuple(Predicate(**x) for x in data['success_criteria'])
    data['hard_gates'] = tuple(Predicate(**x) for x in data.get('hard_gates',()))
    baseline = dict(data['baseline'])
    baseline['facts'] = tuple(baseline['facts'])
    data['baseline'] = Baseline(**baseline)
    return StageSpec(**data)


def observation_from_dict(data: dict) -> Observation:
    data = dict(data)
    data['evidence_ids'] = tuple(data.get('evidence_ids',()))
    return Observation(**data)


def synthetic_demo() -> dict:
    """Three made-up stages; two completed milestones consume 30% of a fixed plan."""
    def make_stage(stage_id, title, predicate):
        return StageSpec('SYNTHETIC-GOAL',stage_id,1,1,title,'SYNTHETIC-WINDOW',
                         '2026-11-01','2026-11-30',
                         (Predicate('done',predicate,'合成观察记录，不是真实来源核验',
                                    '仅该指定产物或回应；不测独立能力','允许工具和经同意的支持，支持本身不扣分','shared',True),),
                         (Predicate('permission','示例中的允许条件已明确','合成允许状态',
                                    '仅此示例任务','不代替真实权限确认','environment',True),),
                         BudgetNode('criteria',1,children=(BudgetNode('done-node',1,'done'),)),
                         100,Baseline(stage_id+'-baseline','2026-11-01',('合成起点：该里程碑尚未达成',)),
                         hard_gates_reviewed=True)
    stages = (make_stage('S1','整理出本轮可确认的需求','约定的三项需求已写出并被本人确认'),
              make_stage('S2','形成可使用的联系材料','联系材料通过事先列出的内容与使用范围检查'),
              make_stage('S3','取得目标方的实质回应','目标方已就当前请求给出可核实的实质回应'))
    def obs(spec, predicate_id, value):
        return Observation(spec.goal_id,spec.stage_id,1,1,spec.window_id,predicate_id,
                           'observed',value,'2026-11-20','2026-11-20',('SYNTHETIC-'+spec.stage_id+'-'+predicate_id,))
    batches = tuple((obs(spec,'done',i<2),obs(spec,'permission',True)) for i,spec in enumerate(stages))
    reports = tuple(evaluate_stage(spec, batch, as_of='2026-11-25') for spec,batch in zip(stages,batches))
    plan = PlanSpec('SYNTHETIC-GOAL','SYNTHETIC-PLAN',1,
                    BudgetNode('plan',1,children=(BudgetNode('s1-node',.05,'S1'),
                                                BudgetNode('s2-node',.25,'S2'),
                                                BudgetNode('s3-node',.7,'S3'))),
                    tuple((x.stage_id,x.frame) for x in stages))
    return {'scope':'all synthetic; original deterministic research code, not a validated life scale or production integration',
            'stage_requests':[{'operation':'stage','spec':asdict(s),'observations':[asdict(o) for o in b],
                               'as_of':'2026-11-25'} for s,b in zip(stages,batches)],
            'stage_reports':[asdict(x) for x in reports], 'plan_spec':asdict(plan),
            'plan_progress':evaluate_plan(plan,reports),
            'metric_gap_example':gap_closure(baseline=20,current=30,target=30,scale='ratio',direction='increase'),
            'takeaway':'S1=100 and S2=100 while the fixed plan progress is 30; raw metric 30 can close its own 20→30 gap by 100. These three denominators are different.'}


def main():
    try:
        if sys.argv[1:]==['--demo']:
            result = synthetic_demo()
        elif sys.argv[1:]:
            raise ValueError('usage: stage_engine.py --demo OR JSON request on stdin')
        else:
            request = json.load(sys.stdin)
            if request.get('operation')=='stage':
                spec = stage_from_dict(request['spec'])
                observations = tuple(observation_from_dict(x) for x in request['observations'])
                report = evaluate_stage(spec,observations,as_of=request['as_of'])
                result = {'scope':'research calculation; semantic/evidence validity not certified',
                          'report':asdict(report),'next_requirements':next_requirements(spec,report)}
            elif request.get('operation')=='gap':
                result = gap_closure(**request['metric'])
            else:
                raise ValueError('operation must be stage or gap')
        print(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False))
        return 0
    except (ValueError,TypeError,KeyError) as exc:
        print(json.dumps({'error':str(exc),'result':'not_scored'},ensure_ascii=False))
        return 2


if __name__=='__main__':
    raise SystemExit(main())
