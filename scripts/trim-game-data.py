import json, sys
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(f'{src}/data1.0.json'))
b = d['buildings']
recipes, used = [], set()
for r in d['recipes'].values():
    if not r['inMachine'] or len(r['producedIn']) != 1:
        continue
    m = r['producedIn'][0]
    if r['isVariablePower']:
        mw = (r['minPower'] + r['maxPower']) / 2
    else:
        mw = b[m]['metadata'].get('powerConsumption', 0)
    recipes.append({
        'id': r['className'], 'name': r['name'], 'alt': r['alternate'], 'time': r['time'],
        'machine': m, 'mw': mw,
        'in': [[i['item'], i['amount']] for i in r['ingredients']],
        'out': [[p['item'], p['amount']] for p in r['products']],
    })
    used.add(m)
    for x in r['ingredients'] + r['products']: used.add(x['item'])
items = {k: {'name': v['name'], 'stack': v['stackSize'], 'liquid': v['liquid'], 'decay': v['radioactiveDecay'], 'sink': v['sinkPoints']}
         for k, v in d['items'].items()}
for k, v in d['resources'].items():
    items.setdefault(k, {'name': k, 'stack': 0, 'liquid': False, 'decay': 0, 'sink': 0})
machines = {m: {'name': b[m]['name'], 'mw': b[m]['metadata'].get('powerConsumption', 0)} for m in sorted(used) if m in b}
nodes = [{'id': n['id'], 'r': n['resource'], 'p': n['purity'], 't': n['nodeType'], 'x': round(n['x']), 'y': round(n['y']), 'z': round(n['z'])}
         for n in json.load(open(f'{src}/nodes.json'))]
json.dump({'items': items, 'machines': machines, 'recipes': recipes, 'resources': sorted(d['resources'].keys())},
          open(f'{out}/recipes.json', 'w'), separators=(',', ':'))
json.dump(nodes, open(f'{out}/nodes.json', 'w'), separators=(',', ':'))
from collections import Counter
print(len(recipes), 'recipes', len(items), 'items', len(machines), 'machines', len(nodes), 'nodes')
print(Counter(n['t'] for n in nodes), Counter(n['p'] for n in nodes))
print(machines)
