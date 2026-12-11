"""Check explicit resource commitments, not real-world safety or authorization."""
import json
import sys
from decimal import Decimal, InvalidOperation, localcontext
from fractions import Fraction


def nonempty(value, label):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(label + ' must be a nonempty string')
    return value


def fields(value, required, label):
    if not isinstance(value, dict) or set(value) != set(required):
        raise ValueError(label + ' must contain exactly ' + ','.join(required))


def amount(value):
    if value is None:
        return None
    if type(value) not in (str, int, float) or len(str(value)) > 120:
        raise ValueError('amount must be a nonnegative finite decimal or null')
    try:
        d = Decimal(str(value))
    except InvalidOperation as exc:
        raise ValueError('invalid decimal') from exc
    if not d.is_finite() or d < 0 or abs(d.as_tuple().exponent) > 1000:
        raise ValueError('invalid or unsupported amount')
    return Fraction(d)


def render(value):
    if value is None:
        return None
    with localcontext() as ctx:
        ctx.prec = max(40, len(str(abs(value.numerator))) + len(str(value.denominator)) + 5)
        s = format(Decimal(value.numerator) / Decimal(value.denominator), 'f')
    return s.rstrip('0').rstrip('.') if '.' in s else s


def check(data):
    fields(data, ('resources', 'commitments'), 'request')
    if not isinstance(data['resources'], list) or not 1 <= len(data['resources']) <= 200:
        raise ValueError('resources must contain 1..200 records')
    if not isinstance(data['commitments'], list) or len(data['commitments']) > 1000:
        raise ValueError('commitments must be a list of at most1000 records')
    resources = {}
    for row in data['resources']:
        fields(row, ('id', 'unit', 'window', 'available', 'protected'), 'resource')
        rid = nonempty(row['id'], 'resource id')
        if rid in resources:
            raise ValueError('duplicate resource id')
        resources[rid] = dict(id=rid, unit=nonempty(row['unit'], 'unit'),
                              window=nonempty(row['window'], 'window'),
                              available=amount(row['available']), protected=amount(row['protected']),
                              committed=Fraction(0), proposed=Fraction(0), unknown=[])
    seen = set()
    for row in data['commitments']:
        fields(row, ('id', 'state', 'exposures'), 'commitment')
        cid = nonempty(row['id'], 'commitment id')
        if cid in seen:
            raise ValueError('duplicate commitment id')
        seen.add(cid)
        if row['state'] not in ('committed', 'proposed', 'completed', 'released'):
            raise ValueError('unknown commitment state')
        if not isinstance(row['exposures'], list):
            raise ValueError('exposures must be a list')
        seen_resources = set()
        for exp in row['exposures']:
            fields(exp, ('resource_id', 'maximum'), 'exposure')
            rid = nonempty(exp['resource_id'], 'exposure resource')
            if rid not in resources or rid in seen_resources:
                raise ValueError('unknown or duplicated exposure resource')
            seen_resources.add(rid)
            value = amount(exp['maximum'])
            if row['state'] in ('completed', 'released'):
                continue
            if value is None:
                resources[rid]['unknown'].append(cid)
            else:
                resources[rid][row['state']] += value
    outputs = []
    for row in resources.values():
        avail, protected = row['available'], row['protected']
        cap = None if avail is None or protected is None else avail - protected
        total = row['committed'] + row['proposed']
        status = ('over_limit' if cap is not None and total > cap else
                  'unresolved' if cap is None or row['unknown'] else 'arithmetic_within_limit')
        outputs.append(dict(id=row['id'], unit=row['unit'], window=row['window'],
                            spendable=render(cap), committed_known=render(row['committed']),
                            proposed_known=render(row['proposed']), total_known=render(total),
                            remaining_after_known=render(None if cap is None else cap-total),
                            unknown_commitment_ids=row['unknown'], status=status))
    statuses = {x['status'] for x in outputs}
    overall = 'over_limit' if 'over_limit' in statuses else 'unresolved' if 'unresolved' in statuses else 'arithmetic_within_limit'
    return dict(schema_version='poju.commitment-budget.v1', status=overall, resources=outputs,
                external_execution_performed=False, authorization_verified=False,
                real_world_risk_certified=False,
                scope='Declared arithmetic only; truthful inputs, omitted obligations, linked resource buckets, permissions and actual risk require separate review.')


def main():
    try:
        data = json.load(sys.stdin, parse_float=str,
                         parse_constant=lambda s: (_ for _ in ()).throw(ValueError('nonfinite JSON number')))
        out = check(data)
    except (ValueError, TypeError, KeyError) as exc:
        print(json.dumps(dict(status='invalid_input', error=str(exc), external_execution_performed=False), ensure_ascii=False))
        return 2
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
