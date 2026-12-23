# Clinics 1-3 by hand from the source's prose (Majors: Matt's plan; Minors and
# Rookies: the versions written from it). Words are the source's own.
WARM = {'n': 0, 'name': 'Group-wide warm-up', 'tag': '6:05 · everyone', 'goal': '', 'keys': ['Jog', 'High knees', 'Slide shuffles', 'Karaoke', 'Sprints'], 'steps': []}
THROW = {'name': 'Throwing warm-up', 'tag': '6:10 · partners', 'goal': '', 'keys': [], 'steps': [
 '1 minute: feet perpendicular to throwing partner, rotate the upper body and throw, 15 feet',
 '1 minute: feet perpendicular to partner, figure 8s with the hands and throw, 15 feet',
 '1 minute: feet apart, rock forward and back, 20 feet', '1 minute: step and throw, 30 feet',
 '1 minute: shuffle and throw, 40 feet', '2 minutes: shuffle and throw, 50 feet', '1 minute: max distance']}
def d(name, tag, goal='', keys=(), steps=(), extra=()):
    return {'name': name, 'tag': tag, 'goal': goal, 'keys': list(keys), 'steps': list(steps), 'extra': list(extra)}
MAJ_HOUR = lambda thr_end, focus: [
 {'t': '6:00', 'label': 'Welcome and introductions (Matt)', 'min': 5}, {'t': '6:05', 'label': 'Group-wide warm-up', 'min': 5},
 {'t': '6:10', 'label': 'Throwing warm-up', 'min': thr_end}] + ([{'t': '6:18', 'label': '', 'min': 2}] if thr_end == 8 else []) + [
 {'t': '6:20', 'label': focus, 'min': 10}, {'t': '6:30', 'label': 'Stations', 'min': 30}]
BAYS12 = [{'bay': 'Bays 1 and 2', 'what': 'Infield work (Groups 1 and 2)'}, {'bay': 'Bay 3', 'what': 'Tee work with a heavy bat'}, {'bay': 'Bay 4', 'what': 'Soft toss'}, {'bay': 'Bay 5', 'what': 'Machine, 12 to 15 balls per player'}]
SETUP = 'Set-up: For Majors, we start with the facility wide open.'
majors = [
 {'level': 'majors', 'num': 1, 'title': 'Glove work', 'when': 'Sun, Jan 10, 6–7 PM', 'status': 'matt', 'notes': [SETUP, 'The throwing block says 6:10 to 6:20; the reps add up to 8 minutes (question 1 for Matt).'],
  'hour': MAJ_HOUR(10, 'Partner semicircle glove progressions'), 'bays': BAYS12, 'rotation': '', 'rotationNote': 'No rotation note in Matt’s plan (question 4 for Matt).',
  'drills': [WARM, dict(THROW, tag='6:10 to 6:20 · partners'),
   d('Partner semicircle glove progressions', '6:20 · focus · partners', 'Draw a semicircle in front of the feet with the ball, in an athletic stance. The partner throws short hops; the receiver gets the ball out in front of the circle, glove tip down, chest low to the ground.',
     ['Center, 10 each: glove on the ground, so the ball has the least movement to cover, as quickly as possible.', 'Forehand, 10 each: angle the feet open to get forehands, good posture, receive the ball in front.', 'Backhand: glove-side elbow slightly bent.']),
   d('Drill 1: Forehand grid', 'Bays 1 and 2', 'Get low, hop, use proper footwork receiving the ball, and make a strong throw to the target. Players line up at the back of the bay. The coach can adjust where the receiving player is. (The rest of this line is cut off in Matt’s copy.)', [],
     ['Set up the starting cone on the left side for lefties (right side for righties), with another cone 10 feet away and slightly in front of it. Hop step; roll the ball to the first cone. The player retrieves it, throws to the coach or player up front, and backpedals to the starting cone.',
      'Set a cone 10 feet across from the starting cone. Roll the ball for the player to receive, throw back, and backpedal to the starting cone.', 'Set up a cone slightly behind the second cone and repeat.', 'Set up a cone two feet behind the third cone and repeat.']),
   d('Drill 2: Backhand grid', 'Bays 1 and 2', 'Same goal: get low, hop, use proper footwork receiving the ball, and make a strong throw to the target. This is Drill 1 mirrored, so every ball goes to the player’s backhand side.', [],
     ['Set up the starting cone on the right side for lefties (left side for righties), with another cone 10 feet away and slightly in front of it, on the backhand side. Hop step; roll the ball to that cone. The player crosses over, takes it backhand with the glove-side elbow slightly bent, as in the warm-up, plants, throws to the coach or player up front, and backpedals to the starting cone.',
      'Set a cone 10 feet across from the starting cone on the backhand side. Roll the ball there for the player to take backhand, throw back, and backpedal to the starting cone.', 'Set up a cone slightly behind the second cone and repeat.', 'Set up a cone two feet behind the third cone and repeat.']),
   d('Drill 3 (time permitting): First base footwork', 'Bays 1 and 2', 'The player faces the coach with feet straddling the side of the base. Three cones go in front of the base, a full leg length away: one straight in front, one at the right corner and one at the left corner.',
     ['The coach throws or tosses to one of the three cone areas and calls out the color.', 'The player steps with the glove-hand foot to get the ball, glove out front.'], ['Repeat several times. After each throw, the player resets their feet.'])]},
 {'level': 'majors', 'num': 2, 'title': 'Short hops and the double play', 'when': 'Sun, Jan 17, 6–7 PM', 'status': 'matt', 'notes': [SETUP],
  'hour': MAJ_HOUR(8, 'On-knee group one hop'), 'bays': BAYS12, 'rotation': 'As a batter leaves the machine, they go to Bays 1 and 2, and the batter from Bay 4 moves into the cage line.',
  'drills': [WARM, dict(THROW, tag='6:10 to 6:18 · partners'),
   d('On-knee group one hop', '6:20 · focus · groups of 4', 'Repeat until the group can get 40 in a row.', [],
     ['Divide players into groups of 4 (there can be several groups at once).', 'All players go down on both knees in a diamond.', 'Players throw a short hop, or low to the ground, in this order: catcher to second, second to first, first to third, third to catcher.']),
   d('Turn 2, “Monkey in the Cage”', 'Bays 1 and 2', 'The coach gives a smooth grounder to the “SS,” who underhands it to the 2nd baseman, who turns and throws to the player at “1st base.” Change the distances so the SS has to move.', [],
     ['Divide players into three lines: against the wall, to serve as SS; 2nd base; 1st base.', 'Work with the second baseman on the right footwork: (a) retrieve the ball, (b) touch the top rear corner of the bag, (c) throw to the 1st baseman.',
      'After the throw to 2nd, the SS moves into the 2nd baseman line. After receiving the toss, the 2nd baseman moves into the SS line. Then rotate so the 1st baseman becomes SS. (Matt’s wording; see question 5 for Matt.)'])]},
 {'level': 'majors', 'num': 3, 'title': 'Baserunning and infield talk', 'when': 'Sun, Jan 24, 6–7 PM', 'status': 'matt', 'notes': [SETUP],
  'hour': MAJ_HOUR(8, 'Baserunning and leading'), 'bays': [{'bay': 'Bays 1 and 4', 'what': 'Infield work (Groups 1 and 2)'}, {'bay': 'Bays 2 and 3', 'what': 'Not in Matt’s plan yet (question 7 for Matt)'}, {'bay': 'Bay 5', 'what': 'Machine, 12 to 15 balls per player'}],
  'rotation': 'As a batter leaves the machine, they go to the infield in Bays 1 and 4, and the next player from the infield moves into the cage line.',
  'drills': [WARM, dict(THROW, tag='6:10 to 6:18 · partners'),
   d('Baserunning', '6:20 · focus · everyone', 'Make players run and see if they turn and locate the ball area.',
     ['Baserunning starts with the crack of the bat. Don’t worry about watching the ball; concentrate on a great jump out of the box.', 'Don’t be concerned with where the ball was hit. The first 4 or 5 steps build acceleration. Stay low out of the box like a sprinter out of the blocks, gradually rise up, then locate the ball out of the corner of the eye.',
      'Run to 1st base in a straight line.', 'If the ball is hit or bunted in front of the plate, the runner stays on the baseline all the way to 1st. This limits the catcher’s view (it applies to dropped third strikes as well).', 'On balls hit to the 3rd baseman, runners look to the 1st base coach, who tells them whether to run through the bag, make a turn or go to 2nd.', 'The goal is to touch the front of 1st base.']),
   d('Leading', '6:20 · focus · everyone', '', ['Review the situation with the coach (outs, inning, score and hitter at the plate). Look to the 3rd base coach for signs.', 'Never make a move off the base until you know the pitcher has the ball.', 'The primary lead is when the pitcher is receiving the sign from the catcher: push off the base, left foot in front of right foot, step the right foot in front of the left foot, and a large shuffle.']),
   d('Infield communication', 'Bays 1 and 4', 'Pitchers, 1st basemen, 2nd basemen and catchers.',
     ['The coach hits ground balls from the 1st base side of home plate to the right side of the infield. P, 2nd and 1st work on ground ball communication. Catchers alternate backing up 1st base, yelling to the pitcher to get over there.', 'The coach hits all types of ground balls to the right side of the infield. The pitcher makes sure to call it when they can get the ball: “I’ve got it.”', 'Runners can be added to the situation.']),
   d('Closing game', 'End of the hour', 'For Matt to fill in. His plan has the heading with nothing under it yet.')]},
]
MIN_COMMON = ['Throwing build-up: same seven reps at shorter distances: 10, 10, 15, 20, 30 and 35 feet, then max distance capped at 60 feet (a Minors base path). Younger arms need accuracy before distance.',
 'Softer balls first: start glove work with safety or soft-core baseballs, then move to real balls once kids are catching cleanly.', 'Rolled before hit: coaches roll grounders before they hit them, and drop the hop step until kids have the footwork.',
 'Bay 3: tee work with each kid’s own bat, no heavy bat. A heavy bat at this age tends to slow the swing and change mechanics.', 'Bay 5: machine at a slower kid-pitch speed, 10 to 12 balls per player, helmets on.', 'Goals: smaller targets to hit, such as 20 in a row in place of 40.']
SMALL_HOUR = lambda focus: [{'t': '5:00', 'label': 'Welcome, warm-up and the shorter throwing build-up', 'min': 18}, {'t': '5:18', 'label': '', 'min': 2}, {'t': '5:20', 'label': focus, 'min': 10}, {'t': '5:30', 'label': 'Stations', 'min': 30}]
MIN_BAYS = [{'bay': 'Bays 1 and 2', 'what': 'Infield work'}, {'bay': 'Bay 3', 'what': 'Tee work, own bat'}, {'bay': 'Bay 4', 'what': 'Soft toss'}, {'bay': 'Bay 5', 'what': 'Machine, slower, 10 to 12 balls'}]
SHARE_MIN = 'Minors runs in the 5:00 to 6:00 PM hour with Rookies, so every Majors time moves one hour earlier. How the bays split is a question for Matt.'
minors = [
 {'level': 'minors', 'num': 1, 'title': 'Glove work', 'when': 'Sun, Jan 10, 5–6 PM', 'status': 'draft', 'notes': [SHARE_MIN], 'common': MIN_COMMON, 'hour': SMALL_HOUR('Semicircle glove progressions'), 'bays': MIN_BAYS, 'rotation': '',
  'drills': [d('Semicircle glove progressions', '5:20 · focus · partners', 'Same drill as Majors, partners 10 to 15 feet apart, with tossed short hops. 10 each: center, forehand, backhand.'),
   d('Drill 1: Forehand grid', 'Bays 1 and 2', 'Matt’s grid with cones about 8 feet apart and rolled balls only.'),
   d('Drill 2: Backhand grid', 'Bays 1 and 2', 'The mirrored grid, rolled balls, no hop step until the footwork is there.'),
   d('Drill 3 (time permitting): First base footwork', 'Bays 1 and 2', 'Same three cones, soft tosses from about 15 feet.')]},
 {'level': 'minors', 'num': 2, 'title': 'Short hops and the force at second', 'when': 'Sun, Jan 17, 5–6 PM', 'status': 'draft', 'notes': [SHARE_MIN], 'common': MIN_COMMON, 'hour': SMALL_HOUR('On-knee group one hop'), 'bays': MIN_BAYS,
  'rotation': 'Machine batters go to Bays 1 and 2, and the Bay 4 batter moves into the cage line.',
  'drills': [d('On-knee group one hop', '5:20 · focus · groups of 4', 'Same diamond of 4 on both knees, about 20 feet apart, soft balls. Goal: 20 in a row.'),
   d('Force at second', 'Bays 1 and 2', 'The coach rolls a grounder to the SS, who underhands it to the 2nd baseman covering the bag. The 2nd baseman catches it with a foot on the bag. Add the throw to 1st only once the feed and the catch are steady. Same three lines and rotation as Matt’s Turn 2 drill.')]},
 {'level': 'minors', 'num': 3, 'title': 'Baserunning and infield talk', 'when': 'Sun, Jan 24, 5–6 PM', 'status': 'draft', 'notes': [SHARE_MIN], 'common': MIN_COMMON, 'hour': SMALL_HOUR('Baserunning'),
  'bays': [{'bay': 'Bays 1 and 4', 'what': 'Infield communication'}, {'bay': 'Bay 5', 'what': 'Machine, slower, 10 to 12 balls'}],
  'rotation': 'Machine batters go to the infield in Bays 1 and 4, and the next infielder moves into the cage line.',
  'drills': [d('Baserunning', '5:20 · focus · everyone', 'Matt’s points on running to 1st stay as written: a great jump out of the box, a straight line, stay on the baseline on balls in front of the plate, touch the front of the bag, and look to the 1st base coach.'),
   d('Leaving the base in place of leading', '5:20 · focus · everyone', 'The runner stands in a ready stance with a foot on the bag and goes when the pitch reaches the batter. A coach pitches so kids practice the timing. This swaps out Matt’s primary lead until the Minors rule on leads is confirmed.'),
   d('Infield communication', 'Bays 1 and 4', 'The coach rolls or softly hits balls to the right side. P, 2nd and 1st call “Ball!” then “Mine!” or “I’ve got it.” The pitcher practices running to cover 1st. Add runners later.'),
   d('Closing game', 'End of the hour', 'To match Matt’s Majors game once he fills it in.')]},
]
ROO_COMMON = ['Warm-up: jog, high knees, side shuffles, skips and short sprints. Karaoke is swapped for skips, which are easier at this age.',
 'Stations: small groups with a coach in each bay, plenty of space between kids, and helmets on in every hitting bay.', 'Bay 3: tee work with their own bat, aiming at a spot on the net.',
 'Bay 4: dry swings: stance, load, stride and swing with no ball, then a few soft-toss swings with light balls.', 'Bay 5: coach pitch with soft balls, 8 to 10 swings each, in place of the machine.']
ROO_THROW = d('Dry throwing build-up', '5:10 to 5:18 · no ball', 'The same every clinic.', [], ['Make an L: throwing arm up in an L with the elbow at shoulder height, then hold it. 1 minute.', 'Point, step, throw: point the glove-side hand at the partner, step toward them, throw with no ball. 2 minutes.',
 'One-knee throws: throwing-side knee down, rotate the upper body and throw with no ball. 1 minute.', 'Towel drill: hold a small towel and snap it at a target in front of them with a full throwing motion. 2 minutes.', 'Soft-ball catch: a few real throws with soft balls to a partner 15 feet away. 2 minutes.'])
ROO_HOUR = lambda focus: [{'t': '5:00', 'label': 'Welcome and warm-up', 'min': 10}, {'t': '5:10', 'label': 'Dry throwing build-up', 'min': 8}, {'t': '5:18', 'label': '', 'min': 2}, {'t': '5:20', 'label': focus, 'min': 10}, {'t': '5:30', 'label': 'Stations', 'min': 30}]
ROO_BAYS = lambda b12: [{'bay': 'Bays 1 and 2', 'what': b12}, {'bay': 'Bay 3', 'what': 'Tee work, own bat'}, {'bay': 'Bay 4', 'what': 'Dry swings + soft toss'}, {'bay': 'Bay 5', 'what': 'Coach pitch, soft balls, 8 to 10 swings'}]
SHARE_ROO = 'Rookies clinics follow Tom’s idea from the Dec 22 meeting: most reps are dry, with simulated throws and fielding and no ball or glove. Real balls come in only at the end of a drill, and only soft ones. Rookies shares the 5:00 to 6:00 PM hour with Minors, so the two groups split the bays.'
rookies = [
 {'level': 'rookies', 'num': 1, 'title': 'Ready position and fielding', 'when': 'Sun, Jan 10, 5–6 PM', 'status': 'draft', 'notes': [SHARE_ROO], 'common': ROO_COMMON, 'hour': ROO_HOUR('Alligator fielding, no ball'), 'bays': ROO_BAYS('Shadow fielding'), 'rotation': '',
  'drills': [ROO_THROW, d('Alligator fielding, no ball', '5:20 · focus · everyone', 'Kids get in ready position. On “Go,” they field an imaginary ground ball: glove hand low like an alligator’s bottom jaw, top hand over it like the top jaw, chest down. Then the coach points left or right, and they shuffle and field again.'),
   d('Shadow fielding', 'Bays 1 and 2', 'The same forehand and backhand directions as Matt’s grids, with no ball. Kids shuffle to the cone, “alligator” the ball, then crow hop and make a dry throw. Finish with five rolled soft balls each.')]},
 {'level': 'rookies', 'num': 2, 'title': 'Throwing and the force out', 'when': 'Sun, Jan 17, 5–6 PM', 'status': 'draft', 'notes': [SHARE_ROO], 'common': ROO_COMMON, 'hour': ROO_HOUR('Towel throwing relay'), 'bays': ROO_BAYS('Step on the bag'), 'rotation': '',
  'drills': [ROO_THROW, d('Towel throwing relay', '5:20 · focus · groups of 4', 'Groups of 4 stand in a diamond on their feet. Each kid makes a towel throw toward the next player around the diamond, in Matt’s order: catcher to 2nd, 2nd to 1st, 1st to 3rd, 3rd to catcher. Goal: every kid gets 10 good throws.'),
   d('Step on the bag', 'Bays 1 and 2', 'The coach rolls a soft ball to a fielder near 2nd, who carries it and steps on the bag for a force out. Then they do it with a short underhand toss to a partner on the bag. This builds the idea behind Matt’s Turn 2 drill without a long throw.')]},
 {'level': 'rookies', 'num': 3, 'title': 'Running the bases and calling the ball', 'when': 'Sun, Jan 24, 5–6 PM', 'status': 'draft', 'notes': [SHARE_ROO], 'common': ROO_COMMON, 'hour': ROO_HOUR('Run through 1st'),
  'bays': [{'bay': 'Bays 1 and 4', 'what': '“Mine!”'}, {'bay': 'Bay 5', 'what': 'Coach pitch, soft balls'}], 'rotation': 'Batters go to the infield in Bays 1 and 4 afterward.',
  'drills': [ROO_THROW, d('Run through 1st', '5:20 · focus · everyone', 'From a batting stance, kids drop a pretend bat (never throw it), sprint to 1st in a straight line, run through the bag and touch its front. They look to the 1st base coach after crossing. Then add “round the bag” when the coach waves them on.', ['No leads in Rookies. Runners keep a foot on the bag until the ball is hit.']),
   d('“Mine!”', 'Bays 1 and 4', 'The coach rolls a soft ball between two kids. Whoever can get it calls “Mine!” and the other backs off. This is the same call Matt teaches in Infield communication.'),
   d('Closing game', 'End of the hour', 'To match Matt’s Majors game once he fills it in.')]},
]
for p in majors: p['drills'][0] = dict(WARM)
PLANS13 = majors + minors + rookies
