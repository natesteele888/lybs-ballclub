# Diagrams for clinic drills whose words give a layout. Legend words are the
# drill's own. Keyed by drill name (same drill, same picture at every level).
def P(x, y, l): return {'t': 'player', 'x': x, 'y': y, 'label': l}
def C(x, y): return {'t': 'cone', 'x': x, 'y': y, 'label': ''}
def Co(x, y): return {'t': 'coach', 'x': x, 'y': y, 'label': 'Co'}
def B(x, y): return {'t': 'base', 'x': x, 'y': y, 'label': ''}
def A(f, t, k='ball'): return {'from': list(f), 'to': list(t), 'kind': k}
D = {}
# Forehand grid: start on one side, cones 2-5 across (the ASCII in Matt's plan).
D['Drill 1: Forehand grid'] = {'field': 'open', 'items': [P(25, 55, 'Pl'), C(25, 62), C(70, 30), C(70, 45), C(70, 60), C(70, 75), Co(50, 12)],
  'arrows': [A((50, 15), (69, 44)), A((26, 55), (68, 46), 'run'), A((70, 43), (51, 15))], 'legend': [['Pl', 'Player'], ['Co', 'Coach']]}
D['Drill 2: Backhand grid'] = {'field': 'open', 'items': [P(75, 55, 'Pl'), C(75, 62), C(30, 30), C(30, 45), C(30, 60), C(30, 75), Co(50, 12)],
  'arrows': [A((50, 15), (31, 44)), A((74, 55), (32, 46), 'run'), A((30, 43), (49, 15))], 'legend': [['Pl', 'Player'], ['Co', 'Coach']]}
D['Drill 3 (time permitting): First base footwork'] = {'field': 'open', 'items': [B(50, 70), P(50, 76, 'Pl'), C(50, 52), C(36, 56), C(64, 56), Co(50, 15)],
  'arrows': [A((50, 18), (37, 55))], 'legend': [['Pl', 'Player'], ['Co', 'Coach']]}
D['Semicircle glove progressions'] = D['Partner semicircle glove progressions'] = {'field': 'open', 'items': [P(50, 75, 'Re'), P(50, 20, 'Pa')],
  'arrows': [A((50, 23), (50, 66)), A((50, 66), (50, 70))], 'legend': [['Re', 'Receiver'], ['Pa', 'Partner']]}
diamond = [P(50, 82, 'C'), P(50, 22, '2B'), P(80, 52, '1B'), P(20, 52, '3B')]
D['On-knee group one hop'] = {'field': 'open', 'items': diamond,
  'arrows': [A((50, 78), (50, 26)), A((53, 25), (77, 49)), A((76, 52), (24, 52)), A((23, 55), (47, 80))],
  'legend': [['C', 'Catcher'], ['2B', 'Second'], ['1B', 'First'], ['3B', 'Third']]}
D['Towel throwing relay'] = {'field': 'open', 'items': diamond, 'arrows': [A((50, 78), (50, 26)), A((53, 25), (77, 49)), A((76, 52), (24, 52)), A((23, 55), (47, 80))],
  'legend': [['C', 'Catcher'], ['2B', '2nd'], ['1B', '1st'], ['3B', '3rd']]}
D['Turn 2, “Monkey in the Cage”'] = {'field': 'open', 'items': [Co(50, 85), P(20, 25, 'SS'), B(48, 30), P(52, 26, '2B'), P(85, 55, '1B')],
  'arrows': [A((48, 82), (22, 28)), A((23, 26), (49, 27)), A((55, 28), (83, 53))], 'legend': [['SS', 'SS (against the wall)'], ['2B', '2nd baseman'], ['1B', '1st baseman'], ['Co', 'Coach']]}
D['Force at second'] = {'field': 'open', 'items': [Co(50, 85), P(22, 30, 'SS'), B(50, 30), P(52, 26, '2B')],
  'arrows': [A((48, 82), (24, 33)), A((25, 29), (49, 27))], 'legend': [['SS', 'SS'], ['2B', '2nd baseman'], ['Co', 'Coach']]}
D['Infield communication'] = {'field': 'diamond', 'items': [Co(56, 88), P(50, 60, 'P'), P(68, 42, '2B'), P(80, 58, '1B'), P(50, 92, 'C')],
  'arrows': [A((56, 85), (72, 52)), A((50, 92), (78, 66), 'run')], 'legend': [['P', 'Pitcher'], ['2B', '2nd baseman'], ['1B', '1st baseman'], ['C', 'Catcher'], ['Co', 'Coach']]}
D['Fly balls'] = {'field': 'open', 'items': [Co(50, 85), P(50, 45, 'F')], 'arrows': [A((50, 82), (68, 22)), A((50, 45), (66, 25), 'run'), A((66, 25), (52, 82))], 'legend': [['F', 'Fielder'], ['Co', 'Coach']]}
D['Towel pitching drill'] = {'field': 'open', 'items': [P(50, 80, 'Pl'), P(50, 40, 'Pa')], 'arrows': [A((50, 77), (50, 46))], 'legend': [['Pl', 'Player with the towel'], ['Pa', 'Partner holding the glove']]}
D['Catchers: blocking'] = {'field': 'plate', 'items': [P(50, 75, 'C'), Co(50, 25)], 'arrows': [A((50, 28), (50, 66)), A((50, 28), (38, 66)), A((50, 28), (62, 66))], 'legend': [['C', 'Catcher'], ['Co', 'Coach']]}
D['Four-corner throwing'] = {'field': 'open', 'items': [P(22, 22, 'Pl'), P(78, 22, 'Pl'), P(78, 78, 'Pl'), P(22, 78, 'Pl')],
  'arrows': [A((26, 22), (74, 22)), A((78, 26), (78, 74)), A((74, 78), (26, 78)), A((22, 74), (22, 26))], 'legend': [['Pl', 'Player']]}
D['Slow rollers'] = {'field': 'diamond', 'items': [Co(50, 90), P(36, 60, 'F'), P(80, 58, '1B')], 'arrows': [A((50, 87), (44, 74)), A((36, 60), (43, 72), 'run'), A((44, 72), (78, 60))], 'legend': [['F', 'Fielder'], ['1B', '1st'], ['Co', 'Coach']]}
D['Banana turn at 1st'] = {'field': 'diamond', 'items': [P(50, 88, 'R'), Co(88, 64)], 'arrows': [A((53, 86), (74, 78), 'run'), A((74, 78), (80, 58), 'run'), A((80, 58), (72, 44), 'run')], 'legend': [['R', 'Runner'], ['Co', 'Coach']]}
D['Rundowns'] = {'field': 'open', 'items': [B(15, 50), B(85, 50), P(18, 44, 'F'), P(82, 44, 'F'), P(50, 50, 'R')],
  'arrows': [A((20, 47), (44, 50), 'run'), A((46, 54), (25, 54), 'run'), A((79, 46), (22, 46))], 'legend': [['F', 'Fielder'], ['R', 'Runner']]}
D['Cutoffs and relays'] = {'field': 'open', 'items': [Co(85, 15), P(80, 25, 'OF'), P(50, 50, 'Cu'), B(20, 78), P(22, 72, 'Pl')],
  'arrows': [A((83, 18), (80, 22)), A((78, 28), (53, 48)), A((47, 52), (24, 70))], 'legend': [['OF', 'Outfielder'], ['Cu', 'Cutoff'], ['Pl', 'Player at the base'], ['Co', 'Coach']]}
D['Where do I go?'] = {'field': 'diamond', 'items': [Co(50, 93), P(50, 60, 'P'), P(80, 58, '1B'), P(66, 44, '2B'), P(34, 44, 'SS'), P(20, 58, '3B'), P(50, 84, 'C'), P(22, 22, 'LF'), P(50, 15, 'CF'), P(78, 22, 'RF')],
  'arrows': [], 'legend': [['Co', 'Coach at home'], ['P', 'Pitcher'], ['C', 'Catcher']]}
D['Dry swing line'] = {'field': 'open', 'items': [P(20, 55, 'Pl'), P(40, 55, 'Pl'), P(60, 55, 'Pl'), P(80, 55, 'Pl'), Co(50, 20)], 'arrows': [], 'legend': [['Pl', 'Player'], ['Co', 'Coach']]}
D['Run through 1st'] = {'field': 'diamond', 'items': [P(50, 88, 'K'), Co(88, 64)], 'arrows': [A((53, 86), (82, 56), 'run'), A((82, 56), (88, 50), 'run')], 'legend': [['K', 'Kid'], ['Co', '1st base coach']]}
D['“Mine!”'] = {'field': 'open', 'items': [Co(50, 85), P(35, 35, 'K'), P(65, 35, 'K')], 'arrows': [A((50, 82), (50, 40))], 'legend': [['K', 'Kid'], ['Co', 'Coach']]}
D['Step on the bag'] = {'field': 'open', 'items': [Co(50, 85), B(50, 35), P(38, 42, 'F')], 'arrows': [A((50, 82), (40, 46)), A((38, 42), (48, 36), 'run')], 'legend': [['F', 'Fielder'], ['Co', 'Coach']]}
