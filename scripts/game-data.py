"""Download and trim game data into src/lib/data/game (run: pnpm data)."""
import json, os, urllib.request
from collections import Counter

# Pinned upstream commits; bump to update.
RECIPES_URL = 'https://raw.githubusercontent.com/greeny/SatisfactoryTools/fb43f813c03eb306b0e8d0047a8c53ae010044e0/data/data1.0.json'
NODES_URL = 'https://raw.githubusercontent.com/rockfactory/satisfactory-logistics/bbd951f26507432d3e50923fb02d0348829b0752/src/recipes/WorldResourceNodes.json'
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'lib', 'data', 'game')


def fetch(url):
    with urllib.request.urlopen(url) as r:
        return json.load(r)


d = fetch(RECIPES_URL)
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
         for n in fetch(NODES_URL)]
json.dump({'items': items, 'machines': machines, 'recipes': recipes, 'resources': sorted(d['resources'].keys())},
          open(f'{OUT}/recipes.json', 'w'), separators=(',', ':'))
json.dump(nodes, open(f'{OUT}/nodes.json', 'w'), separators=(',', ':'))
print(len(recipes), 'recipes', len(items), 'items', len(machines), 'machines', len(nodes), 'nodes')
print(Counter(n['t'] for n in nodes), Counter(n['p'] for n in nodes))
