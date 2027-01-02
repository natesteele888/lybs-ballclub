"""Drill layer content for LYBS Coaching. Run to write data/drill-layer.json.

Skills and tiers are the LYBS Dashboard's (lybs-reporting/skills.js, SKILLS_SEED
and TIERS_SEED), copied word for word so a coach sees the same standard the
board does. Drills are first drafts for the Director of Development to replace.
No player data lives here: only skills, drills and plan templates.
"""
import json, pathlib, re, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from guide_quiz import MESSAGE, GUIDE, QUIZ, BOOKLET

L = ['tball', 'rookies', 'minors', 'majors']

DOMAINS = [
    {'key': 'fielding', 'label': 'Fielding', 'icon': '🧤'},
    {'key': 'hitting', 'label': 'Hitting', 'icon': '🏏'},
    {'key': 'baserunning', 'label': 'Baserunning', 'icon': '👟'},
    {'key': 'battery', 'label': 'Pitching & Catching', 'icon': '⚾'},
    {'key': 'awareness', 'label': 'Game awareness', 'icon': '🧠'},
    {'key': 'approach', 'label': 'Approach & commitment', 'icon': '🤝'},
]

# Word for word from the Dashboard's starter catalogue.
SKILLS = [
    ('f_slow_roller', 'fielding', 'Charges a slow ground ball', 'Moves in on it rather than waiting, and fields it moving forward.'),
    ('f_clean_field', 'fielding', 'Fields a routine ground ball cleanly', 'Glove down early, body in front, ball secured before the throw.'),
    ('f_throw_target', 'fielding', 'Throws to the right base', 'Knows where the play is before the ball arrives.'),
    ('f_fly_ball', 'fielding', 'Settles under a fly ball', 'Gets to the spot and camps, rather than reaching at the last moment.'),
    ('h_contact', 'hitting', 'Puts the ball in play', 'Makes contact in live at-bats, not only off a tee or front toss.'),
    ('h_strike_zone', 'hitting', 'Lays off pitches out of the zone', 'Takes a ball that is clearly high, low or wide.'),
    ('h_two_strike', 'hitting', 'Battles with two strikes', 'Shortens up and keeps the at-bat alive rather than swinging bigger.'),
    ('b_run_through', 'baserunning', 'Runs out a single', 'Runs hard through the bag every time, including on a routine ground ball.'),
    ('b_read_ball', 'baserunning', 'Picks up the ball in play', 'Finds the ball rather than watching the base coach the whole way.'),
    ('b_secondary', 'baserunning', 'Takes a secondary lead', 'Moves with the pitch and is ready to advance on a passed ball.'),
    ('p_strikes', 'battery', 'Throws strikes from the mound', 'Can put the ball in the zone when asked to, over an inning.'),
    ('c_blocks', 'battery', 'Keeps the ball in front behind the plate', 'Drops and blocks rather than reaching, on a ball in the dirt.'),
    ('a_signs', 'awareness', 'Looks for signs from the coach', 'Checks the third-base coach before stepping in and between pitches.'),
    ('a_backup', 'awareness', 'Backs up the play', 'Moves to back up a base or the throw without being told.'),
    ('a_count', 'awareness', 'Knows the situation', 'Can say the count, the outs and where the play is if asked.'),
    ('x_attendance', 'approach', 'Comes to practice', 'Turns up to the sessions they can, and lets the coach know when they cannot.'),
    ('x_coachable', 'approach', 'Takes a coaching point and tries it', 'Has a go at the adjustment in the next rep rather than the next week.'),
    ('x_teammate', 'approach', 'Supports teammates', 'On the rail, first out of the dugout, encourages after a mistake.'),
]

# Word for word from the Dashboard's TIERS_SEED.
TIERS = [
    {'id': 'tier_rookies', 'division': 'Rookies', 'label': 'Ready for Rookies', 'note': 'Coach-pitch fundamentals and being part of a team.',
     'requires': ['f_clean_field', 'h_contact', 'b_run_through', 'x_attendance', 'x_coachable']},
    {'id': 'tier_minors', 'division': 'Minors', 'label': 'Ready for Minors', 'note': 'Live pitching, and knowing where the play is.',
     'requires': ['f_clean_field', 'f_slow_roller', 'f_throw_target', 'h_contact', 'h_strike_zone', 'b_run_through', 'b_read_ball', 'a_signs', 'x_attendance']},
    {'id': 'tier_majors', 'division': 'Majors', 'label': 'Ready for Majors', 'note': 'Full game, faster pitching, and playing without prompts.',
     'requires': ['f_clean_field', 'f_slow_roller', 'f_throw_target', 'f_fly_ball', 'h_contact', 'h_strike_zone', 'h_two_strike', 'b_run_through', 'b_read_ball', 'b_secondary', 'a_signs', 'a_backup', 'a_count', 'x_attendance', 'x_coachable']},
]

LEVELS = [
    {'id': 'tball', 'label': 'T-Ball', 'ages': 'about 4 to 6', 'towardTier': 'tier_rookies', 'nextLevel': 'rookies',
     'length': 45, 'block': 'Keep each drill to 8 to 10 minutes. Short and moving beats long and perfect.',
     'core': [],
     'alsoHere': ['x_teammate'],
     'unlocks': [
         'Hitting off a tee, and everyone bats',
         'Runners go one base at a time',
         'Learning where first base is, which way to run, and to run through it',
     ],
     'headStart': ['b_read_ball', 'a_signs'],
     'headStartDrills': ['u_turn_first'],
     'headStartNote': 'Late in the season, kids moving up to Rookies can start on turns at first and checking the coach.'},
    {'id': 'rookies', 'label': 'Rookies', 'ages': 'about 6 to 8', 'towardTier': 'tier_minors', 'nextLevel': 'minors',
     'length': 75, 'block': 'Drills of 10 to 12 minutes. Get every kid a lot of touches.',
     'core': ['p_strikes'],
     'coreNote': 'Kids start pitching at the midpoint of the season, and every Minors game is kid pitch. Start every player who wants to pitch early, with a pitching block in practice from the third week on.',
     'alsoHere': ['x_coachable', 'x_teammate'],
     'unlocks': [
         'Coach pitch the first half of the season, kid pitch from the midpoint (42 feet in baseball, one inning, 25 to 30 pitches)',
         'Runners can take up to 2 bases on a hit; from week 5 they can keep going on a ball to the outfield until it is thrown in',
         'Running through first, and turns at first',
         'No stealing or leading yet; bunting is allowed and taught',
     ],
     'softLabel': '8U', 'softAges': 'about 6 to 8',
     'softUnlocks': [
         'Coach pitch the first half of the season, kid pitch from the midpoint (windmill from 35 feet, one inning, 25 to 30 pitches)',
         'An 11-inch optic yellow safety ball, and batters wear helmets with face masks',
         'Runners can take up to 2 bases on a hit; no stealing yet',
         'Running through first, and turns at first',
     ],
     'softCoreNote': 'Kids start pitching windmill at the midpoint of the season, and every 10U game is kid pitch. Start every player who wants to pitch early, with a pitching block in practice from the third week on.',
     'softHeadStartNote': 'Late in the season, kids moving up to 10U can start on leaving when the pitch crosses the plate, sliding, and catching in gear.',
     'headStart': ['b_secondary', 'c_blocks', 'f_fly_ball'],
     'headStartDrills': ['u_slide', 'u_catcher'],
     'headStartNote': 'Late in the season, kids moving up to Minors can start on leaving when the pitch crosses the plate, sliding, and catching in gear.'},
    {'id': 'minors', 'label': 'Minors', 'ages': 'about 8 to 10', 'towardTier': 'tier_majors', 'nextLevel': 'majors',
     'length': 90, 'block': 'Drills of 12 to 15 minutes. With 3 or more coaches, run stations.',
     'core': ['p_strikes', 'c_blocks'],
     'coreNote': 'Minors is kid pitch the whole season. Pitching and catching go in every practice, and every throw counts toward the day\'s pitch count.',
     'alsoHere': ['x_coachable', 'x_teammate'],
     'unlocks': [
         'Kid pitch from 46 feet in baseball (35 in softball), 60-foot base paths',
         'Runners can leave once the pitch crosses the plate, and steal any base but first',
         'Slide or avoid on a close play at second, third or home',
         'Catchers in full gear',
     ],
     'softLabel': '10U', 'softAges': 'about 8 to 10',
     'softUnlocks': [
         'Kid pitch the whole season, windmill from 35 feet',
         'Runners can leave once the pitch crosses the plate, and steal any base but first',
         'Slide or avoid on a close play at second, third or home',
         'Catchers in full gear',
     ],
     'softCoreNote': '10U is kid pitch the whole season. Windmill pitching and catching go in every practice, and every throw counts toward the day\'s limits.',
     'softHeadStartNote': 'Late in the season, kids moving up to 12U can start on playing without prompts and knowing the situation.',
     'headStart': ['b_secondary', 'a_count'],
     'headStartDrills': ['u_leads', 'u_dropped_third'],
     'headStartNote': 'Late in the season, kids moving up to Majors can start on leads, the dropped third strike and playing without prompts.'},
    {'id': 'majors', 'label': 'Majors', 'ages': 'about 10 to 12', 'towardTier': None, 'nextLevel': None,
     'length': 90, 'block': 'Drills of 15 minutes. Run stations, and let players lead the warm-up.',
     'core': ['p_strikes', 'c_blocks'],
     'coreNote': 'Pitching and catching stay in every practice, from a 50-foot mound.',
     'alsoHere': ['x_teammate'],
     'unlocks': [
         'Leads allowed, and steals of any base but first',
         'Dropped third strike and the infield fly rule',
         '50-foot mound and 70-foot base paths in baseball',
         'Headfirst slides allowed',
     ],
     'softLabel': '12U', 'softAges': 'about 10 to 12',
     'softUnlocks': [
         'Kid pitch every game, windmill',
         'Stealing, sliding and the rest follow the league\'s 12U softball rules',
     ],
     'softCoreNote': 'Windmill pitching and catching stay in every practice.',
     'headStart': [], 'headStartDrills': [],
     'headStartNote': ''},
]


HUB = 'https://www.lunenburgybs.com/coaching-resources/t-ball-coaches-resource-hub/165055'
LLU = 'https://www.littleleague.org/university/articles/'


def D(id, title, skills, levels, minutes, group, equipment, setup, run, points, game, by, coaches=1, links=None, tags=None):
    return {'id': id, 'title': title, 'skills': skills, 'levels': levels, 'minutes': minutes, 'group': group,
            'coaches': coaches, 'equipment': equipment, 'setup': setup, 'run': run, 'points': points,
            'game': game, 'byLevel': by, 'links': links or [], 'tags': tags or []}


DRILLS = [
    # ---- Every practice ----
    D('ev_warmup', 'Dynamic warm-up lines', [], L, 8, 'Whole team', ['Cones'],
      'Two or three lines on the foul line, cones 20 yards out.',
      ['Jog out and back.', 'High knees, butt kicks, side shuffles both ways, karaoke.', 'Arm circles small to big, forward and back.', 'Finish with two short sprints.'],
      ['Keep it moving, no standing in line.', 'Loud and fast beats slow and quiet.'],
      'Last line to the cone picks up the cones.',
      {'tball': 'Call it "animal walks": bear crawl, frog jumps, crab walk. 5 minutes is plenty.',
       'rookies': 'Coach leads every move and counts out loud.',
       'minors': 'Add a lunge walk with a twist before throwing.',
       'majors': 'A player leads it. The coach just watches.'}),
    D('ev_catch', 'Catch play progression', [], L, 10, 'Pairs', ['A ball for every pair'],
      'Partners face each other in two lines, 15 to 20 feet apart to start.',
      ['Wrist flicks: elbow up, flick the ball with the wrist only (10).', 'One knee: throwing-side knee down, turn and throw (10).', 'Feet set: point the glove at the target, step and throw (10).', 'Back up a few steps each round.'],
      ['Four-seam grip across the seams.', 'Point the glove at your partner, then step toward them.', 'Catch with two hands, thumbs together above the waist.'],
      'Pairs count catches in a row. Drop it and start over.',
      {'tball': 'Use soft balls and stay 10 to 15 feet apart. Big target: hands up by your face.',
       'rookies': 'Work up to 30 to 40 feet. Name the grip every round.',
       'minors': 'Finish with 5 quick-feet throws: catch, turn and throw fast.',
       'majors': 'Add long toss out to 100 to 120 feet on an arc, then come back in on a line.'}),
    D('ev_huddle', 'Close-out huddle', ['x_teammate', 'x_attendance'], L, 4, 'Whole team', [],
      'Everyone takes a knee in a circle.',
      ['One thing we did well today.', 'One thing we work on next time.', 'Two shout-outs for a good teammate moment.', 'When and where the next practice or game is.'],
      ['Praise the effort and the try, not only the result.', 'Keep it under 5 minutes.'],
      'Break on "1, 2, 3, team!"',
      {'tball': 'One thing only, and lots of high fives.',
       'rookies': 'Ask a player to say the shout-out.',
       'minors': 'Players give the shout-outs. The coach adds the plan for next time.',
       'majors': 'A captain runs it. The coach adds anything left.'}),
    D('ev_scrimmage', 'Controlled scrimmage', ['h_contact', 'a_count', 'a_backup'], ['rookies', 'minors', 'majors'], 15, 'Whole team', ['Bases', 'Helmets', 'Buckets of balls'],
      'Half the team bats, half fields, coaches pitch. Switch every 6 batters.',
      ['Each batter gets 3 to 5 pitches.', 'Stop the play to teach, then replay it.', 'Rotate fielders a spot every switch.'],
      ['Pick one thing to coach today and let the rest go.', 'Keep the next batter on deck so nobody waits.'],
      'Fielders score a point for every out, batters for every ball in play.',
      {'rookies': 'Coach pitches. Runners take up to 2 bases on a hit, like in games.',
       'minors': 'Start some at-bats with runners on to practice where the play is.',
       'majors': 'Kid pitchers throw, inside their pitch counts. Leads and steals are on.'}),
    D('ev_relay', 'Run the bases relay', ['b_run_through'], ['tball', 'rookies'], 8, 'Two teams', ['Bases', 'Cones'],
      'Split into two teams, one at home and one at second.',
      ['On "go", the first runner from each team runs all the bases back to where they started.', 'Tag the next runner\'s hand.', 'First team done wins.'],
      ['Touch every base with your foot.', 'Run on the inside of the base path.'],
      'Losing team picks up the bases.',
      {'tball': 'Coaches stand on each base and point which way to go.',
       'rookies': 'Make a banana turn at every base, not a square corner.'}),

    # ---- Fielding: routine ground ball ----
    D('f1_alligator', 'Alligator hands', ['f_clean_field'], L, 10, 'Pairs or lines', ['A ball for every pair', 'Soft balls for T-Ball'],
      'Partners 10 to 15 feet apart, one rolls and one fields.',
      ['Start from the knees: glove open on the ground, out in front.', 'Partner rolls it in. Glove is the bottom jaw, throwing hand the top jaw: chomp.', 'Bring the ball to the belly button.', 'Move up to the feet in a wide ready stance.'],
      ['Glove down early, fingers touching the dirt.', 'Eyes watch the ball all the way into the glove.', 'Ball to the belly before anything else.'],
      'Ten clean chomps in a row and the pair switches.',
      {'tball': 'Stay on the knees most of the time. Say "alligator" out loud.',
       'rookies': 'Half on knees, half on feet. Roll a little harder.',
       'minors': 'Feet only, with a shuffle step to the ball before the chomp.',
       'majors': 'Coach hits short fungoes. Field, chomp, and come up throwing.'}),
    D('f1_ready_field', 'Ready, creep, field', ['f_clean_field'], L, 12, 'Lines', ['Bucket of balls', 'Cones'],
      'Fielders in a line at shortstop, coach 30 feet in front.',
      ['Ready: feet wide, knees bent, glove out.', 'Creep: two small steps in as the coach rolls or hits.', 'Field it out front of the body, between the feet.', 'Throw to a coach at first, go to the back of the line.'],
      ['Body in front of the ball, not beside it.', 'Field it out in front, where the eyes can see it.', 'Secure the ball before the throw.'],
      'Count clean fields as a team. Beat the team score from last practice.',
      {'tball': 'Coach rolls it slow. Field it and run it to the coach instead of throwing.',
       'rookies': 'Roll and short hops. Throw to a coach at first.',
       'minors': 'Fungo ground balls, some to the glove side and some to the backhand.',
       'majors': 'Full fungo from home, throw across to first with a real first baseman.'}),
    D('f1_gate', 'Gate drill', ['f_clean_field'], L, 10, 'Lines', ['Two cones per line', 'Bucket of balls'],
      'Set two cones 3 to 4 feet apart as a gate. Fielder stands behind it.',
      ['Coach rolls the ball through the gate.', 'Fielder shuffles to stay in front and fields it in the gate.', 'Nothing gets through.'],
      ['Move the feet, not just the glove.', 'Stay low the whole way.'],
      'Every ball that gets through is a point for the coach. Beat the coach.',
      {'tball': 'Wide gate, slow rolls.',
       'rookies': 'Narrow the gate as they get it.',
       'minors': 'Roll it to either side so they shuffle before fielding.',
       'majors': 'Hit them, and make the gate narrow. Add the throw to first.'}),

    # ---- Fielding: slow roller ----
    D('f2_charge_cone', 'Charge the cone', ['f_slow_roller'], ['tball', 'rookies', 'minors', 'majors'], 10, 'Lines', ['Cones', 'Bucket of balls'],
      'Cone halfway between the fielder and the coach.',
      ['Coach rolls a slow one.', 'Fielder runs in past the cone, fields it with two hands moving forward.', 'Throw to a coach at first.'],
      ['Go get it. Don\'t wait for it.', 'Slow down just before the ball, then field it out front.', 'Two hands unless the coach says otherwise.'],
      'A point for every ball fielded past the cone.',
      {'tball': 'Head start only. Roll it slow and just run in and pick it up with two hands.',
       'rookies': 'Run in, two hands, then throw to the coach at first.',
       'minors': 'Add the runner from home so there is a reason to hurry.',
       'majors': 'On a ball that has stopped dead, show the barehand pick-up. Everything rolling is still two hands.'}),
    D('f2_beat_runner', 'Beat the runner', ['f_slow_roller', 'b_run_through'], ['rookies', 'minors', 'majors'], 12, 'Two groups', ['Bases', 'Helmets', 'Bucket of balls'],
      'Fielders at third and short. Runners in helmets at home. Coach next to home with balls.',
      ['Coach rolls a slow one and the runner goes on the roll.', 'Fielder charges, fields and throws to first.', 'Safe or out, then switch groups.'],
      ['Fielders: hurry the feet, not the throw.', 'Runners: run through the bag every time.'],
      'Fielders get a point for every out, runners for every safe.',
      {'rookies': 'Use a coach at first to catch. Move the runner back a few steps if the fielders never win.',
       'minors': 'Real first baseman. Mix in a few slow ones to the pitcher.',
       'majors': 'Add bunts so the corners and pitcher learn who takes it.'}),

    # ---- Fielding: throw to the right base ----
    D('f3_call_it', 'Call it before it comes', ['f_throw_target', 'a_count'], ['rookies', 'minors', 'majors'], 12, 'Infield', ['Bases', 'Bucket of balls'],
      'Fielders at their spots. A coach or player stands on each base.',
      ['Coach calls the situation: "Runner on first, one out."', 'Every fielder says out loud where the throw goes.', 'Coach hits or rolls it, they make the play.'],
      ['Know it before the ball comes.', 'If you are not sure, the easy out is at first.'],
      'Team point for every right call and right throw.',
      {'rookies': 'Two choices only: first or the lead runner. Keep it to rolls.',
       'minors': 'Add "where\'s the force?" and runners on first and second.',
       'majors': 'Add double plays and cuts. Fielders call it to each other, not to the coach.'}),
    D('f3_color_bases', 'Color bases', ['f_throw_target'], ['tball', 'rookies'], 10, 'Lines', ['Colored cones or bases', 'Soft balls'],
      'A colored cone on each base. Fielders in a line at shortstop.',
      ['Coach rolls the ball and shouts a color.', 'Fielder fields and throws (or runs) to that base.'],
      ['Find the base with your eyes before you throw.', 'Point your glove at the base, then throw.'],
      'Right base is a point. Most points wins.',
      {'tball': 'Head start only. Run the ball to the base instead of throwing.',
       'rookies': 'Throw it. Shout the color later and later to make them think fast.'}),
    D('f3_four_corner', 'Four corners', ['f_throw_target', 'f_clean_field'], ['rookies', 'minors', 'majors'], 10, 'Infield', ['Bases', 'Two balls'],
      'A player on each base, extras in line behind them.',
      ['Throw around the bases: home, first, second, third, home.', 'Follow your throw to the back of the next line.', 'Switch directions after a few rounds.'],
      ['Turn the glove side to the target before throwing.', 'Catch it ready to throw.'],
      'Time three laps. Beat the time.',
      {'rookies': 'Short bases if needed. One ball only.',
       'minors': 'Add a second ball going the other way once they are good.',
       'majors': 'Two balls at once, and full 70-foot bases.'}),

    # ---- Fielding: fly ball ----
    D('f4_drop_step', 'Drop step and go', ['f_fly_ball'], ['rookies', 'minors', 'majors'], 10, 'Lines', ['Tennis balls or soft balls'],
      'Fielders in a line facing the coach, 15 feet away.',
      ['Coach points left or right.', 'Fielder opens the hip that way and runs back on an angle.', 'Coach tosses it over the shoulder to catch on the run.'],
      ['First step is back, not in.', 'Run on the balls of the feet so the eyes don\'t bounce.'],
      'Catch three in a row and step back a spot.',
      {'rookies': 'Head start only. Tennis balls, short tosses.',
       'minors': 'Real balls once they are catching the soft ones.',
       'majors': 'Longer tosses, and call "ball!" before the catch.'}),
    D('f4_camp', 'Get there and camp', ['f_fly_ball'], ['rookies', 'minors', 'majors'], 12, 'Outfield', ['Bucket of balls', 'Soft balls'],
      'Outfielders in a line, coach throws or hits high flies.',
      ['Run to where it is coming down.', 'Get there, stop the feet, glove up.', 'Catch it above the head on the throwing-hand side.'],
      ['Feet stopped before the ball comes down.', 'Two hands up, thumbs together.'],
      'A point for being stopped and set before the catch, catch or not.',
      {'rookies': 'Head start only. Tennis balls tossed high but short.',
       'minors': 'Coach throws them high. Move to fungo when they are ready.',
       'majors': 'Fungo deep and shallow, and throw to the cutoff after the catch.'}),
    D('f4_two_call', 'Two-ball communication', ['f_fly_ball', 'a_backup'], ['minors', 'majors'], 10, 'Outfield pairs', ['Bucket of balls'],
      'Two fielders 30 feet apart. Coach hits or throws between them.',
      ['Whoever has it calls "Ball! Ball!".', 'The other says "Take it!" and backs up behind.', 'Switch spots.'],
      ['Call it loud and early.', 'The one not catching still runs, to back up.'],
      'Lose a point for any ball nobody called.',
      {'minors': 'Throw them so both kids can get there.',
       'majors': 'Teach that the center fielder has priority.'}),

    # ---- Hitting: contact ----
    D('h1_tee_target', 'Tee to target', ['h_contact'], L, 12, 'Stations', ['Tees', 'Net or fence', 'Bucket of balls', 'Helmets'],
      'Tees 10 feet from a net or fence with a target taped on it.',
      ['Feet even, knuckles lined up, bat on the shoulder.', 'Eyes on the ball, swing level, hit the target.', 'Five swings, then switch.'],
      ['Keep the head still and watch the ball off the tee.', 'Finish the swing all the way around.'],
      'A point for every swing that hits the target.',
      {'tball': 'Start at the tee they use in games. Run to a cone after every hit.',
       'rookies': 'Move the tee to inside and outside spots.',
       'minors': 'Tee work is a warm-up, then go live.',
       'majors': 'Use the tee for a one-thing fix, then go live.'}),
    D('h1_front_toss', 'Front toss', ['h_contact'], ['tball', 'rookies', 'minors', 'majors'], 12, 'Stations', ['Screen', 'Bucket of balls', 'Helmets'],
      'Coach sits behind a screen 15 to 20 feet away and tosses underhand.',
      ['Toss to the middle of the plate.', 'Five swings, then rotate.', 'Mix in a few that should be taken.'],
      ['See the ball, hit the ball.', 'Short, quick swing.'],
      'Ball in play is a point.',
      {'tball': 'Head start only. Toss from 10 feet, slow.',
       'rookies': 'This is the step to coach pitch. Toss from the screen, nice and easy.',
       'minors': 'Toss a bit firmer and move the location.',
       'majors': 'Firm tosses, and call the count before each one.'}),
    D('h1_live_rounds', 'Live rounds with a goal', ['h_contact', 'x_coachable'], ['rookies', 'minors', 'majors'], 15, 'Whole team', ['Bases', 'Helmets', 'Bucket of balls'],
      'One batter in, one on deck, everyone else in the field.',
      ['Each batter gets 5 pitches, the way pitches come in games.', 'Give one coaching point after the round, not between every pitch.'],
      ['Contact in live at-bats is the goal, not distance.', 'Same swing from the tee to the field.'],
      'Team point for every ball in play. Beat the last practice.',
      {'rookies': 'Coach pitch the first half of the season, then kid pitch from the midpoint.',
       'minors': 'Kid pitchers throw, inside their pitch counts.',
       'majors': 'Kid pitchers, and start some at-bats with a count like 1-1.'}),

    # ---- Hitting: strike zone ----
    D('h2_yes_no', 'Yes or no', ['h_strike_zone'], ['rookies', 'minors', 'majors'], 10, 'Stations', ['Screen', 'Bucket of balls', 'Helmets'],
      'Front toss or coach pitch.',
      ['Batter says "yes" or "no" out loud as each pitch comes in.', 'Swing only on "yes".', 'Coach mixes in balls that are clearly high, low or wide.'],
      ['Decide early.', 'A good take is as good as a good swing.'],
      'A point for every right yes or no, swing or take.',
      {'rookies': 'Use it in the kid-pitch half of the season. Keep the bad ones very clearly bad.',
       'minors': 'Mix in a few on the edges.',
       'majors': 'Call the count first. Ahead, swing only at your pitch.'}),
    D('h2_hoop', 'Hula hoop zone', ['h_strike_zone', 'p_strikes'], ['rookies', 'minors', 'majors'], 12, 'Pitchers and batters', ['Hula hoop or tape box', 'Bucket of balls', 'Helmets'],
      'Hang a hoop or tape a box on the backstop the size of the zone.',
      ['A pitcher throws at the hoop.', 'A batter stands in without swinging and calls ball or strike.', 'Switch after 10.'],
      ['Batters: track the ball all the way.', 'Pitchers: aim for the middle of the hoop.'],
      'Pitcher and batter both score when the call is right.',
      {'rookies': 'Use it once kid pitch starts at the midpoint.',
       'minors': 'Good every week for pitchers and hitters at once.',
       'majors': 'Tape a smaller box inside for the pitchers.'}),
    D('h2_two_color', 'Two-color balls', ['h_strike_zone'], ['rookies', 'minors'], 10, 'Stations', ['Balls in two colors', 'Screen', 'Helmets'],
      'Coach tosses from behind a screen, mixing two colors of balls.',
      ['Before the round, say which color to swing at.', 'Batter only swings at that color.'],
      ['See it early so you can decide.', 'Hold the swing if it is the wrong color.'],
      'A point for every right swing and right take.',
      {'rookies': 'A good first step before the hoop.',
       'minors': 'Swap colors in the middle of a round.'}),

    # ---- Hitting: two strikes ----
    D('h3_start_02', 'Start at 0-2', ['h_two_strike'], ['minors', 'majors'], 12, 'Whole team', ['Bases', 'Helmets', 'Bucket of balls'],
      'Live pitching or coach pitch. Every at-bat starts 0-2.',
      ['Batter has to put it in play or foul it off.', 'Strike out and the next batter is up.'],
      ['Choke up and widen out a little.', 'Protect the plate. Anything close, swing.'],
      'A point for a ball in play or a foul. Two for a hit.',
      {'minors': 'Coach pitches it firm so they get the right timing.',
       'majors': 'Kid pitchers, and runners on base so it counts.'}),
    D('h3_spoil', 'Spoil it', ['h_two_strike', 'h_contact'], ['minors', 'majors'], 10, 'Stations', ['Screen', 'Bucket of balls', 'Helmets'],
      'Front toss from behind a screen, with tough ones mixed in.',
      ['Batter chokes up and shortens the swing.', 'Coach tosses some on the edges.', 'Foul it off or put it in play.'],
      ['A foul is a win with two strikes.', 'Short swing, not a big one.'],
      'Count fouls and balls in play as one. Ten and switch.',
      {'minors': 'Easy edges at first.',
       'majors': 'Faster tosses and tougher spots.'}),

    # ---- Baserunning: run it out ----
    D('b1_through', 'Through the bag', ['b_run_through'], L, 8, 'Lines', ['Bases', 'Cones', 'Helmets'],
      'Cone 10 to 15 feet past first base, runners at home in a line.',
      ['Swing an empty bat (or hit off a tee), then run.', 'Run hard through first all the way to the cone.', 'Look right for a ball that got away.'],
      ['Hit the front of the bag, don\'t jump at it.', 'Run past the bag, don\'t stop on it.'],
      'Coach times them. Beat your own time.',
      {'tball': 'Coach stands at first. Run to the cone past the bag, then walk back.',
       'rookies': 'Look right at the cone: is the ball loose?',
       'minors': 'Run it out on every ground ball in practice, no matter what.',
       'majors': 'Add the turn on a ball to the outfield.'}),
    D('b1_hit_run', 'Hit and run it out', ['b_run_through', 'h_contact'], L, 10, 'Whole team', ['Tee or screen', 'Bases', 'Helmets'],
      'Hitting station near home. Every swing ends with a run.',
      ['Hit off the tee or front toss.', 'Drop the bat in the box, don\'t throw it.', 'Run hard through first.'],
      ['It is a habit: every hit, every time.', 'Drop the bat, eyes on first.'],
      'Every runner who runs through the bag gets a point for the team.',
      {'tball': 'One base at a time. Stop at first and wait for the next hit.',
       'rookies': 'Run through first. A coach yells "two!" when they can turn and go.',
       'minors': 'Add a fielder so there is a throw to beat.',
       'majors': 'Add live fielders and make it a race.'}),

    # ---- Baserunning: find the ball ----
    D('b2_find_ball', 'Find the ball', ['b_read_ball'], ['rookies', 'minors', 'majors'], 10, 'Lines', ['Bases', 'Bucket of balls', 'Helmets'],
      'Runners on first. Coach at home with balls.',
      ['Coach hits or throws a ball somewhere.', 'Runner points at the ball, then decides: go or stay.', 'Base coach only helps once the ball is behind the runner.'],
      ['Find the ball yourself when it is in front of you.', 'Use the base coach when it is behind you.'],
      'Right choice is a point. Most points wins.',
      {'rookies': 'Up to 2 bases on a hit. From week 5, they can keep going until the outfielder throws it in.',
       'minors': 'Add fly balls: go halfway, wait and read.',
       'majors': 'Add tags on fly balls and going first to third.'}),
    D('u_turn_first', 'Banana turn at first', ['b_read_ball', 'b_run_through'], ['tball', 'rookies', 'minors', 'majors'], 8, 'Lines', ['Bases', 'Cones', 'Helmets'],
      'Cone 10 feet before first and a step into foul ground, to make the curve.',
      ['Runner curves out around the cone, hits the inside of first.', 'Turns toward second, finds the ball, then goes or comes back.'],
      ['Curve early, cut the corner on the bag.', 'Look for the ball after the turn.'],
      'Make the turn without slowing down and get a point.',
      {'tball': 'Head start only, for kids moving up. Walk it first.',
       'rookies': 'A new skill at this level. Walk it, jog it, then run it.',
       'minors': 'Every ball to the outfield gets a turn.',
       'majors': 'Read the outfielder: bobble means go.'}),
    D('b2_coach_or_ball', 'Ball in front, coach behind', ['b_read_ball', 'a_signs'], ['minors', 'majors'], 10, 'Lines', ['Bases', 'Bucket of balls', 'Helmets'],
      'Runners at second. Coach at third waves or holds.',
      ['Coach hits it to the left side or the right side.', 'Ball in front: runner reads it. Ball behind: runner looks to the third-base coach.'],
      ['Ball in front, it is your call.', 'Ball behind, the coach makes the call.'],
      'Point for every runner who reads and listens right.',
      {'minors': 'Keep it to ground balls first.',
       'majors': 'Add fly balls and the tag from second.'}),

    # ---- Baserunning: secondary lead ----
    D('b3_cross', 'Go on the cross', ['b_secondary'], ['rookies', 'minors', 'majors'], 10, 'Lines', ['Bases', 'Helmets', 'Catcher\'s gear'],
      'Runners on first, a pitcher and a catcher.',
      ['Runner gets set with the left foot on the base, knees bent.', 'Shuffle two steps when the pitch reaches the plate.', 'Ball in the dirt: go. Caught: get back.'],
      ['Ready before the pitch, not after.', 'Weight on the balls of the feet.'],
      'A point for every right go or back.',
      {'rookies': 'Head start only. In Minors, runners can leave once the pitch crosses the plate.',
       'minors': 'Runners can\'t leave until the pitch crosses the plate. Practice the timing so nobody leaves early.',
       'majors': 'Leads are on: take a primary lead, then shuffle as the pitch is thrown.'}),
    D('b3_dirt', 'Dirt ball read', ['b_secondary', 'c_blocks'], ['minors', 'majors'], 12, 'Battery and runners', ['Catcher\'s gear', 'Bases', 'Bucket of balls', 'Helmets'],
      'Catcher in gear, runners on third and first. Coach throws balls in the dirt.',
      ['Catcher blocks every ball.', 'Runners go if it gets away, stay if it stays in front.'],
      ['Catcher: keep it in front, then find it.', 'Runner: go the moment it gets past the catcher.'],
      'Catcher and runners keep score against each other.',
      {'minors': 'Soft balls in the dirt to start.',
       'majors': 'Real balls and full secondary leads.'}),

    # ---- Pitching ----
    D('p1_target', 'Target catch', ['p_strikes'], ['rookies', 'minors', 'majors'], 10, 'Pitchers and catchers', ['Catcher\'s gear', 'Balls'],
      'Flat ground first, then the mound at the game distance.',
      ['Catcher sets a target.', 'Pitcher throws 10 and counts the strikes.', 'Every throw counts toward the day\'s pitch count.'],
      ['Eyes on the glove the whole time.', 'Finish toward the target with the chest.'],
      'Beat your strike count from last time.',
      {'rookies': 'From the midpoint of the season, at 42 feet. Keep it short: one inning in games is 25 to 30 pitches.',
       'minors': 'From 46 feet. Count every throw. Follow the pitch count rules.',
       'majors': 'From 50 feet. Move the target in and out.'}),
    D('p1_balance', 'Balance point holds', ['p_strikes'], ['rookies', 'minors', 'majors'], 8, 'Pitchers', ['Balls'],
      'No mound needed.',
      ['Lift the front knee and hold for 2 seconds.', 'Then stride toward the target and throw to a partner.', 'Ten throws, easy effort.'],
      ['Stand tall at the top.', 'Stride straight at the target.'],
      'Hold it without wobbling and get a point.',
      {'rookies': 'Ten easy throws. This is about balance, not speed.',
       'minors': 'Ten throws, then five more from the mound.',
       'majors': 'Add the stretch, for when runners are on.'}),
    D('p1_21', 'Strike 21', ['p_strikes'], ['minors', 'majors'], 10, 'Pitchers and catchers', ['Catcher\'s gear', 'Balls'],
      'Pitcher against the zone.',
      ['Strike is 1 point, a ball is minus 1.', 'First to 21 wins, or stop at the pitch limit for the day.'],
      ['Every pitch is a real pitch, with a plan.', 'Make the zone the target, not the catcher\'s face.'],
      'Play against a teammate or against your best score.',
      {'minors': 'Stop at 25 pitches.',
       'majors': 'Call a spot before each pitch.'}),
    D('u_kid_pitch', 'First mound day', ['p_strikes'], ['rookies'], 10, 'Pitchers and catchers', ['Catcher\'s gear', 'Balls'],
      'For the midpoint of the Rookies season, when kid pitch starts.',
      ['Measure 42 feet.', 'Every kid who wants to try gets 10 throws.', 'Show how to step off the rubber and reset.'],
      ['Easy throws, aim for the catcher.', 'One inning is 25 to 30 pitches. Keep practice throws short.'],
      'Everyone who throws 3 strikes gets a cheer from the team.',
      {'rookies': 'Kid pitch is required from the midpoint of the season, to get ready for Minors.'}),

    # ---- Catching ----
    D('c1_drop', 'Drop and smother', ['c_blocks'], ['rookies', 'minors', 'majors'], 10, 'Catchers', ['Catcher\'s gear', 'Soft balls'],
      'Catcher in full gear in the crouch.',
      ['Coach says "block".', 'Catcher drops to both knees, glove between the legs, chin down.', 'Then the coach tosses soft balls into the dirt.'],
      ['Chin down so the mask covers the throat.', 'Glove in the gap between the knees.', 'Round the shoulders so the ball drops in front.'],
      'Five blocks in a row that stay in front.',
      {'rookies': 'Head start only. Gear on, no balls, just the drop.',
       'minors': 'Soft balls first, then real ones.',
       'majors': 'Throw them to both sides so they have to move to block.'}),
    D('c1_block_find', 'Block and find it', ['c_blocks', 'b_secondary'], ['minors', 'majors'], 10, 'Catchers and runners', ['Catcher\'s gear', 'Balls', 'Bases', 'Helmets'],
      'Catcher in gear, a runner on third.',
      ['Coach throws one in the dirt.', 'Catcher blocks, pops up, finds the ball.', 'Runner goes if it gets away.'],
      ['Block first, then find it.', 'Look at the runner after you have the ball.'],
      'Keep the runner at third and score a point.',
      {'minors': 'A couple of runners only.',
       'majors': 'Make the throw to the pitcher covering home.'}),
    D('u_catcher', 'Catcher first day: gear and stance', ['c_blocks'], ['rookies', 'minors'], 10, 'Catchers', ['Catcher\'s gear'],
      'For any kid who wants to try catching.',
      ['Put the gear on right, and check the fit.', 'Show the stance: feet wide, weight on the toes.', 'Catch soft tosses with the throwing hand behind the back.'],
      ['Throwing hand behind the back or behind the glove.', 'Gear has to fit snug to be safe.'],
      'Everyone who tries it gets a cheer.',
      {'rookies': 'Head start only. Catchers come in Minors.',
       'minors': 'Catchers are in full gear at this level.'}),

    # ---- Awareness: signs ----
    D('a1_look', 'Look, touch, nod', ['a_signs'], L, 10, 'Whole team', ['Bases', 'Helmets'],
      'During batting practice, a coach stands at third base.',
      ['Before stepping in, the batter looks at the coach.', 'Coach gives a sign: take, swing or bunt.', 'Batter nods, then does it.'],
      ['Look before every pitch, not only the first.', 'Keep the signs simple.'],
      'A point for every look. Lose one for a missed sign.',
      {'tball': 'Head start only. Before each swing, look at the coach and get a thumbs up.',
       'rookies': 'Two signs only: swing and bunt.',
       'minors': 'Three signs: swing, bunt, take.',
       'majors': 'Add a steal sign for runners, and a wipe-off.'}),
    D('a1_simon', 'Coach says', ['a_signs', 'x_coachable'], ['tball', 'rookies', 'minors'], 6, 'Whole team', [],
      'Everyone on the foul line facing the coach.',
      ['Coach touches the cap, the belt or the arm.', 'Each one means a move: jog, freeze, jump.', 'Only do it when the coach says "coach says" first.'],
      ['Watch the coach, not the kid next to you.'],
      'Last one standing wins.',
      {'tball': 'Head start only. Pure fun with one sign.',
       'rookies': 'Make the signs the real ones you use in games.',
       'minors': 'Go faster, and use a wipe-off sign.'}),

    # ---- Awareness: backup ----
    D('a2_where', 'Where do I go?', ['a_backup', 'a_count'], ['rookies', 'minors', 'majors'], 12, 'Whole team', ['Bases'],
      'Everyone at their spots on the field, no ball yet.',
      ['Coach calls where the ball is hit: "ground ball to left."', 'Every player jogs to where they go: field it, cover a base or back it up.', 'Freeze, check, then reset.'],
      ['Everyone has a job on every play.', 'Back up behind the base, in line with the throw.'],
      'Team point when all nine are in the right spot.',
      {'rookies': 'Two or three plays only, and no runners.',
       'minors': 'Add a runner on first.',
       'majors': 'Add cuts and relays. The Where Do I Go trainer in LYBS Select has these plays drawn out.'}),
    D('a2_overthrow', 'Overthrow alert', ['a_backup'], ['minors', 'majors'], 10, 'Infield and outfield', ['Bases', 'Bucket of balls'],
      'Players at their spots. Coach throws to bases, some on purpose past the base.',
      ['The backup has to be there before the throw.', 'Field the overthrow and throw it in.'],
      ['Run to back up the moment the ball is in play.', 'Stay deep enough that the ball can\'t get by you too.'],
      'A point every time the backup stops the ball.',
      {'minors': 'Start with first base backups from the right fielder and catcher.',
       'majors': 'Every base, every time.'}),

    # ---- Awareness: situation ----
    D('a3_tell_me', 'Tell me the situation', ['a_count'], ['minors', 'majors'], 6, 'Whole team', [],
      'Use it during any scrimmage or game-like drill.',
      ['Between pitches, the coach points at a player.', 'They say the count, the outs and where the play is.'],
      ['Know it before the pitch.', 'Outs, count, where is the play.'],
      'Team point for every right answer.',
      {'minors': 'Outs and where the play is.',
       'majors': 'Add the count and what to do if the ball is hit to you.'}),
    D('a3_cards', 'Situation cards', ['a_count', 'f_throw_target'], ['minors', 'majors'], 12, 'Whole team', ['Index cards', 'Bases', 'Helmets'],
      'Write situations on cards: runner on second, one out.',
      ['Draw a card and set the runners.', 'Coach hits it, the team plays it out.', 'Talk about it for 30 seconds, then the next card.'],
      ['Think about it before the pitch.', 'Talk to each other.'],
      'Defense scores for the right play, offense for a run.',
      {'minors': 'Easy cards: one runner.',
       'majors': 'Tougher cards: first and third, two outs.'}),

    # ---- Approach ----
    D('x1_first_five', 'First five game', ['x_attendance', 'x_teammate'], L, 6, 'Whole team', ['Balls', 'Cones'],
      'A fun game that starts the minute kids get there.',
      ['Pick one the kids love: pickle, around the horn race, or hot potato.', 'Start it the minute the first kids arrive.'],
      ['Kids want to come early when the start is fun.'],
      'Winner picks the game for next time.',
      {'tball': 'Hot potato or a bucket race.',
       'rookies': 'Pickle between two bases with soft balls.',
       'minors': 'Around the horn race.',
       'majors': 'Players run it themselves.'}),
    D('x1_preview', 'Next time preview', ['x_attendance'], L, 2, 'Whole team', [],
      'The last minute of the huddle.',
      ['Tell them one fun thing coming next practice.', 'Remind them to tell the coach if they can\'t make it.', 'Families can mark Going or Not going on the practice in LYBS Team.'],
      ['Make next time something to look forward to.'],
      'None needed.',
      {'tball': 'Tell the families too.',
       'rookies': 'Tell the families too.',
       'minors': 'Players should tell the coach themselves.',
       'majors': 'Players tell the coach themselves.'}),
    D('x2_one_point', 'One point, next rep', ['x_coachable'], L, 8, 'Inside any drill', [],
      'Use it inside any drill.',
      ['Give one short coaching point, in 5 words or fewer.', 'Player says it back.', 'Next rep, they try it. Praise the try.'],
      ['One point at a time.', 'Praise the try, not the result.'],
      'High five for every try, even when it doesn\'t work yet.',
      {'tball': 'Show it, don\'t tell it.',
       'rookies': 'Show it, then say it in 3 words.',
       'minors': 'They say it back before trying.',
       'majors': 'They pick the cue themselves.'}),
    D('x2_teach_back', 'Teach it back', ['x_coachable', 'x_teammate'], ['rookies', 'minors', 'majors'], 8, 'Pairs', ['Balls'],
      'After a drill, pair up.',
      ['One player teaches the partner the point from today.', 'Then they switch.'],
      ['If you can teach it, you know it.'],
      'Coach picks the best teacher of the day.',
      {'rookies': 'Coach helps the pairs.',
       'minors': 'Pairs on their own.',
       'majors': 'Older players teach a younger station.'}),
    D('x3_rail', 'Rail captain', ['x_teammate'], L, 2, 'Whole team', [],
      'Use it in scrimmages and games.',
      ['Pick a different rail captain each time.', 'They start the cheers and are first out of the dugout.'],
      ['Everyone gets a turn.'],
      'The team picks the best captain of the week.',
      {'tball': 'Captain leads the line out to the field.',
       'rookies': 'Captain starts the cheers.',
       'minors': 'Captain picks up the gear too.',
       'majors': 'Captain runs the warm-up.'}),
    D('x3_pick_me_up', 'Pick-me-up', ['x_teammate'], L, 2, 'Inside any drill', [],
      'Use it inside any drill.',
      ['When a ball gets missed, the nearest teammate says "next one!".'],
      ['Say it every time, to everyone.'],
      'Team point every time someone does it without being told.',
      {'tball': 'Coach models it first.',
       'rookies': 'Coach models it, then lets them do it.',
       'minors': 'Players do it on their own.',
       'majors': 'Players do it on their own.'}),

    # ---- What the rules add ----
    D('u_one_base', 'One base at a time', ['b_run_through', 'b_read_ball'], ['tball'], 8, 'Lines', ['Bases', 'Helmets'],
      'Coaches on every base.',
      ['Runner hits off the tee and runs to first.', 'Stop on the base and listen to the coach.', 'Next hit, go one more base.'],
      ['Run to the base, stop on it, listen.', 'Which way? Point first, then run.'],
      'Every runner who stops on the base gets a high five.',
      {'tball': 'In T-Ball runners go one base at a time.'}),
    D('u_slide', 'Bent-leg slide', ['b_secondary', 'b_read_ball'], ['rookies', 'minors', 'majors'], 10, 'Lines', ['A wet tarp or grass', 'Bases', 'Helmets'],
      'Use wet grass or a tarp, with shoes off for the first try.',
      ['Sit on the grass: one leg bent under the other, like a 4.', 'Then jog in and sit into it.', 'Then run in and slide.'],
      ['Start the slide a body length before the base.', 'Hands up, chin up.', 'Slide or avoid on a close play.'],
      'Best slide of the day gets a cheer.',
      {'rookies': 'Head start only. Slide or avoid comes in Minors.',
       'minors': 'Slide or avoid is the rule on a close play at second, third or home.',
       'majors': 'Headfirst slides are allowed, but teach feet first first.'}),
    D('u_leads', 'Primary lead and back', ['b_secondary'], ['minors', 'majors'], 10, 'Lines', ['Bases', 'Helmets'],
      'Runners on first, a pitcher on the mound.',
      ['Take two and a half steps off.', 'Pitcher looks over or throws over.', 'Get back with a dive or a step to the back of the bag.'],
      ['Know how far to go before you step off.', 'Eyes on the pitcher.'],
      'Pitcher scores for every pick-off, runners for every safe.',
      {'minors': 'Head start only. Leads come in Majors.',
       'majors': 'Leads are allowed in Majors.'}),
    D('u_dropped_third', 'Dropped third strike', ['b_run_through', 'a_count'], ['minors', 'majors'], 8, 'Battery and batters', ['Catcher\'s gear', 'Bases', 'Helmets'],
      'Batter in, catcher in gear.',
      ['Coach rolls a ball past the catcher on strike three.', 'Batter runs hard to first.', 'Catcher tags or throws to first.'],
      ['Batter: if it gets away and first is open, run.', 'Catcher: tag or throw, don\'t stand there.'],
      'Batter scores if safe, catcher if out.',
      {'minors': 'Head start only. The dropped third strike is in Majors.',
       'majors': 'In Majors, run on a dropped third strike when first is open, or with two outs.'}),
    # ---- Clinic-style (tennis balls, PVC, from the knees) ----
    D('k_pvc_steps', 'PVC step-overs into the field', ['f_clean_field', 'f_slow_roller'], L, 10, 'Lines', ['4 or 5 short PVC pipes or sticks', 'Tennis balls'],
      'Lay short PVC pipes on the grass about two steps apart, like a ladder. Coach at the end with tennis balls.',
      ['Step over each pipe with high knees, right foot then left.', 'After the last pipe, drop into a wide fielding stance.', 'Coach rolls a tennis ball, field it with two hands.'],
      ['Little quick steps, not big jumps.', 'Land wide and low, glove out front.'],
      'Clean feet over every pipe and a clean field is a point.',
      {'tball': 'Pipes far apart, walk it first.',
       'rookies': 'Jog it, then field.',
       'minors': 'Fast feet, then a slow roller to charge.',
       'majors': 'Side shuffle over the pipes too, then field to the backhand.'}, tags=['clinic']),
    D('k_tennis_knees', 'Tennis ball soft hands', ['f_clean_field'], L, 8, 'Pairs', ['Tennis balls'],
      'Partners on their knees 8 to 10 feet apart, no gloves.',
      ['Roll a tennis ball. Catch it with two bare hands, fingers down.', 'Give with the hands, like catching an egg.', 'Then bounce it so they catch short hops.'],
      ['Soft hands that give, not hard ones that stab.', 'Fingers point down on a ground ball.'],
      'Catches in a row. Drop it and start over.',
      {'tball': 'Rolls only.',
       'rookies': 'Rolls, then easy bounces.',
       'minors': 'Short hops, from the knees and then from the feet.',
       'majors': 'Off a wall, faster.'}, tags=['clinic']),
    D('k_wall_tennis', 'Wall ball', ['f_clean_field', 'f_fly_ball'], ['rookies', 'minors', 'majors'], 10, 'Lines or alone', ['Tennis balls', 'A wall or a pitch-back net'],
      'Each player stands 10 to 15 feet from a wall or net with a tennis ball.',
      ['Throw it at the wall low, field the bounce.', 'Then throw it high, catch it like a fly ball.', 'Count 20 clean ones.'],
      ['Feet moving to the ball.', 'Two hands on every catch.'],
      'Most clean catches in a minute.',
      {'rookies': 'Use a glove with the tennis ball, short distance.',
       'minors': 'Mix low and high without saying which.',
       'majors': 'One-minute rounds, backhands included.'}, tags=['clinic', 'at home']),
    D('k_tennis_flies', 'Tennis ball fly balls', ['f_fly_ball'], ['tball', 'rookies', 'minors'], 10, 'Lines', ['Tennis balls', 'Tennis racket (optional)'],
      'Coach 20 feet away tosses tennis balls up, or hits them with a racket.',
      ['Call "mine!", run under it, catch it with two hands above the head.', 'Start short, then go higher.'],
      ['Get under it first, then put the glove up.', 'Tennis balls take the fear out of it.'],
      'Three in a row and back up a step.',
      {'tball': 'Head start only. Short, soft tosses, no glove needed.',
       'rookies': 'With the glove. Higher as they get it.',
       'minors': 'Use the racket for real height.'}, tags=['clinic']),

    # ---- At home ----
    D('home_tee', 'Wiffle balls at home', ['h_contact'], L, 10, 'At home', ['Wiffle balls or sock balls', 'A tee or a bucket to set the ball on'],
      'In the yard or garage, with a grown-up.',
      ['Set the ball on a tee or a bucket.', '20 swings, then pick them up.', 'Then a grown-up tosses 20 from the side.'],
      ['Same swing every time: eyes on the ball, finish the swing.'],
      'Count how many go past a line, and beat it next time.',
      {'tball': '10 minutes, a few times a week.', 'rookies': 'Add front toss from a grown-up.',
       'minors': 'Pick an inside or outside spot on the tee.', 'majors': 'Front toss with tougher spots.'}, tags=['at home']),
    D('home_self_toss', 'Toss to yourself', ['f_fly_ball'], L, 5, 'At home', ['A ball', 'Glove'],
      'Anywhere with a little room.',
      ['Toss the ball up and catch it with two hands.', 'Then higher. Then turn around once before the catch.'],
      ['Eyes on the ball the whole way up and down.'],
      'Catches in a row.',
      {'tball': 'Use a soft ball.', 'rookies': 'With the glove.', 'minors': 'Higher, and call "mine!".', 'majors': 'Toss it over your own head and turn to catch it.'}, tags=['at home']),

    # ---- From the league's T-Ball resource hub (Little League University) ----
    D('r_hit_bucket', 'Hit the bucket', ['f_throw_target'], ['tball'], 8, 'Whole team', ['A bucket', 'Soft balls'],
      'Players in a big circle around a bucket.',
      ['Take turns throwing a ball at the bucket.', 'Hitting the bucket is a point, landing it inside is three.'],
      ['Point the glove at the bucket, step and throw.'],
      'Team tries to beat its score.',
      {'tball': 'From the league\'s T-Ball resource hub. Move the circle in or out to fit the kids.'},
      links=[{'label': 'Little League drill page', 'url': LLU + 'tee-ball-drills-hit-the-bucket/'}, {'label': 'LYBS T-Ball resource hub', 'url': HUB}], tags=['league hub']),
    D('r_team_throw', 'Team throwing through the hoop', ['f_throw_target'], ['tball'], 8, 'Teams', ['Hula hoops', 'Soft balls'],
      'Split into teams, each in a line facing a hoop.',
      ['On "go", the first player throws through or into the hoop.', 'Every success is an out for the team. First to three outs wins.'],
      ['Step toward the hoop when you throw.'],
      'First team to three outs wins.',
      {'tball': 'From the league\'s T-Ball resource hub.'},
      links=[{'label': 'Little League drill page', 'url': LLU + 'tee-ball-drills-team-throwing/'}, {'label': 'LYBS T-Ball resource hub', 'url': HUB}], tags=['league hub']),
    D('r_off_def', 'Offense and defense', ['h_contact', 'f_clean_field'], ['tball'], 12, 'Two teams', ['Tees', 'Soft balls', 'Cones', 'A bucket'],
      'One team hits off tees, the other fields behind a cone line.',
      ['Hitters hit every ball into the field.', 'Fielders get the balls and run them to the bucket.', 'Switch when the balls run out.'],
      ['Hitters: watch the ball off the tee.', 'Fielders: two hands, then run it in.'],
      'Count balls in the bucket. Beat the other team.',
      {'tball': 'From the league\'s T-Ball resource hub.'},
      links=[{'label': 'Little League drill page', 'url': LLU + 'tee-ball-drills-offense-and-defense-progression-3/'}, {'label': 'LYBS T-Ball resource hub', 'url': HUB}], tags=['league hub']),
    D('r_lcr', 'Left, center, right', ['f_fly_ball', 'a_backup'], ['tball', 'rookies'], 6, 'Whole team', ['Cones'],
      'Cones in left, center and right field. Players start in left.',
      ['Coach calls a position.', 'Players sprint to that cone, even if they are already running to another one.'],
      ['Listen and change direction fast.', 'Learn where each spot is.'],
      'Last one to the cone does 5 jumping jacks with the coach.',
      {'tball': 'From the league\'s T-Ball resource hub. Great for learning the field.',
       'rookies': 'Add first, second and third base too.'},
      links=[{'label': 'Little League drill page', 'url': LLU + 'tee-ball-drills-left-field-center-field-right-field/'}, {'label': 'LYBS T-Ball resource hub', 'url': HUB}], tags=['league hub']),
]


# Season plan: 8 practices per level. Each practice names its focus skills, in
# order; the builder picks a drill for each one. Practices 7 and 8 add the
# head start for kids moving up.
SEASON = {
    'tball': [
        {'title': 'Practice 1: glove and tee', 'focus': ['f_clean_field', 'h_contact', 'b_run_through']},
        {'title': 'Practice 2: run it out', 'focus': ['b_run_through', 'f_clean_field', 'h_contact']},
        {'title': 'Practice 3: listen and try', 'focus': ['x_coachable', 'h_contact', 'f_clean_field']},
        {'title': 'Practice 4: team day', 'focus': ['f_clean_field', 'b_run_through', 'x_teammate']},
        {'title': 'Practice 5: contact', 'focus': ['h_contact', 'f_clean_field', 'b_run_through']},
        {'title': 'Practice 6: one base at a time', 'focus': ['b_run_through', 'h_contact', 'x_coachable']},
        {'title': 'Practice 7: head start', 'focus': ['f_clean_field', 'h_contact', 'f_slow_roller'], 'headStart': True},
        {'title': 'Practice 8: head start', 'focus': ['h_contact', 'b_run_through', 'b_read_ball'], 'headStart': True},
    ],
    'rookies': [
        {'title': 'Practice 1: fundamentals', 'focus': ['f_clean_field', 'h_contact', 'b_run_through']},
        {'title': 'Practice 2: charge it', 'focus': ['f_slow_roller', 'h_contact', 'a_signs']},
        {'title': 'Practice 3: first pitching day', 'focus': ['p_strikes', 'f_throw_target', 'h_contact', 'b_read_ball']},
        {'title': 'Practice 4: find the ball', 'focus': ['p_strikes', 'b_read_ball', 'f_clean_field', 'h_strike_zone']},
        {'title': 'Practice 5: kid pitch starts', 'focus': ['p_strikes', 'h_strike_zone', 'f_throw_target', 'f_slow_roller']},
        {'title': 'Practice 6: signs and turns', 'focus': ['p_strikes', 'a_signs', 'f_slow_roller', 'b_read_ball']},
        {'title': 'Practice 7: head start', 'focus': ['p_strikes', 'f_clean_field', 'h_strike_zone', 'b_secondary'], 'headStart': True},
        {'title': 'Practice 8: head start', 'focus': ['p_strikes', 'f_throw_target', 'h_contact', 'c_blocks'], 'headStart': True},
    ],
    'minors': [
        {'title': 'Practice 1: fundamentals', 'focus': ['p_strikes', 'f_clean_field', 'h_contact', 'b_run_through']},
        {'title': 'Practice 2: fly balls', 'focus': ['p_strikes', 'c_blocks', 'f_fly_ball', 'h_strike_zone']},
        {'title': 'Practice 3: right base', 'focus': ['p_strikes', 'f_throw_target', 'h_two_strike', 'b_secondary']},
        {'title': 'Practice 4: backups', 'focus': ['p_strikes', 'c_blocks', 'a_backup', 'f_slow_roller', 'h_contact']},
        {'title': 'Practice 5: know the situation', 'focus': ['p_strikes', 'a_count', 'f_fly_ball', 'h_two_strike']},
        {'title': 'Practice 6: go on the cross', 'softTitle': 'Practice 6: go on the release', 'focus': ['p_strikes', 'c_blocks', 'b_secondary', 'f_throw_target', 'h_strike_zone']},
        {'title': 'Practice 7: head start', 'focus': ['p_strikes', 'a_count', 'f_clean_field', 'h_two_strike'], 'headStart': True},
        {'title': 'Practice 8: head start', 'focus': ['p_strikes', 'c_blocks', 'a_backup', 'f_fly_ball', 'b_read_ball'], 'headStart': True},
    ],
    'majors': [
        {'title': 'Practice 1: fundamentals', 'focus': ['f_clean_field', 'h_contact', 'b_run_through', 'p_strikes']},
        {'title': 'Practice 2: fly balls and leads', 'softTitle': 'Practice 2: fly balls and the release', 'focus': ['f_fly_ball', 'h_strike_zone', 'b_secondary', 'c_blocks']},
        {'title': 'Practice 3: right base', 'focus': ['f_throw_target', 'h_two_strike', 'b_read_ball', 'a_signs']},
        {'title': 'Practice 4: backups', 'focus': ['a_backup', 'f_slow_roller', 'h_contact', 'p_strikes']},
        {'title': 'Practice 5: know the situation', 'focus': ['a_count', 'f_fly_ball', 'h_two_strike', 'c_blocks']},
        {'title': 'Practice 6: run the bases', 'focus': ['b_secondary', 'f_throw_target', 'h_strike_zone', 'a_backup']},
        {'title': 'Practice 7: game ready', 'focus': ['a_count', 'f_clean_field', 'h_two_strike', 'p_strikes']},
        {'title': 'Practice 8: game ready', 'focus': ['a_backup', 'f_slow_roller', 'h_contact', 'b_read_ball']},
    ],
}


SOURCES = json.loads((pathlib.Path(__file__).resolve().parent / 'drill_sources.json').read_text())

# Fixes on top of the sourced versions: points, games and level notes that
# had to change with the drill, skill tags that didn't fit, and the one
# place the league's own rules differ from Little League's (MAC Majors
# allows leads, so the lead-off drill stays, sourced to TeamSnap).
OVERRIDES = {
    'f1_gate': {'points': ['Shuffle the feet; don\'t cross them.', 'Get in front, then pick it up with two hands.'], 'game': 'Ten clean pick-ups, then switch jobs.', 'equipment': ['A ball for every pair', 'Cones (optional)'],
                'byLevel': {'tball': 'Glove off, short rolls.', 'rookies': 'Glove off first, then glove on.', 'minors': 'Roll it farther so they have to shuffle more.', 'majors': 'Use it as a quick feet warm-up before ground balls.'}},
    'h2_yes_no': {'points': ['Find the ball at the pitcher\'s hand.', 'Eyes and head still.'], 'game': 'A point for every right call.', 'equipment': ['Helmet'],
                  'byLevel': {'rookies': 'Coach holds the fingers up high so every hitter can see.', 'minors': 'Call it out fast, then add a real pitch to hit.', 'majors': 'Flash the fingers quickly, right at release.'}},
    'p1_21': {'levels': ['rookies', 'minors', 'majors'], 'points': ['Pick a spot inside the hoop.', 'Same delivery every pitch.'], 'game': 'Last pitcher standing wins.', 'equipment': ['Hula hoop', 'Balls'],
              'byLevel': {'rookies': 'From the midpoint of the season, at the Rookies distance, with a big target.', 'minors': 'Count every throw toward the day\'s limit.', 'majors': 'Shrink the target as they get it.'}},
    'a1_simon': {'levels': ['tball', 'rookies'], 'points': ['Eyes on the coach.', 'Move only on "go".'], 'game': 'Last one to freeze helps pick up the balls.',
                 'byLevel': {'tball': 'Head start only. Freeze like a batter, a pitcher, a fielder.', 'rookies': 'Add the hold and go arm signals the base coach uses.'}},
    'k_pvc_steps': {'skills': ['f_clean_field'], 'tags': ['clinic'], 'points': ['Wide base, glove out front.', 'Right-left through the ball, then throw.'], 'game': 'Ten clean in a row, then speed up the rolls.', 'equipment': ['Bucket of balls'],
                    'byLevel': {'tball': 'Slow rolls, and say "wide" out loud.', 'rookies': 'Add the right-left step.', 'minors': 'Faster rolls, and throw to a partner.', 'majors': 'Full speed with a throw to first.'}},
    'home_tee': {'points': ['Freeze, check, then finish the swing.'], 'game': 'Ten good swings in a row.', 'equipment': ['A batting tee', 'Wiffle balls', 'Helmet'],
                 'byLevel': {'tball': 'Ten swings, a few times a week.', 'rookies': 'Ten swings, a few times a week.', 'minors': 'Add the second, taller tee behind the first.', 'majors': 'Two rounds of ten, with the second tee.'}},
    'r_hit_bucket': {'game': 'Get three outs as a team, then try the timed round.'},
    'r_team_throw': {'game': 'Count the team\'s outs, and beat the count next time.'},
    'h2_hoop': {'equipment': ['Catcher\'s gear', 'Balls', 'Helmet']},
    'u_slide': {'skills': [], 'tags': ['rules']},
    'r_lcr': {'skills': [], 'tags': ['league hub']},
    'u_one_base': {'skills': ['b_run_through']},
    'k_wall_tennis': {'skills': ['f_clean_field'], 'tags': ['clinic', 'at home']},
    'u_kid_pitch': {'setup': 'Measure the league\'s kid-pitch distance (42 feet in Rookies baseball, 46 in Minors), with a catcher or coach at the plate.'},
    'u_leads': {'title': 'Lead-off drill', 'source': {'name': 'TeamSnap Skills & Drills: Lead-Off Drill', 'url': 'https://teamsnap.com/community/skills-drills/baseball/baserunning/141-lead-off-drill', 'says': 'A runner leads off first while the pitcher and catcher try to pick them off; mark the farthest safe lead.'},
                'setup': 'A pitcher, a catcher, a first baseman, and a runner in a helmet at first.',
                'run': ['Runner takes a lead as far as they dare.', 'Pitcher throws home; the catcher tries to pick the runner off at first.', 'Mark the farthest lead where they got back safe.', 'Next runner tries to beat that mark.'],
                'diagram': {'field': 'diamond', 'items': [{'t': 'player', 'x': 50, 'y': 66, 'label': 'P'}, {'t': 'player', 'x': 50, 'y': 92, 'label': 'C'}, {'t': 'player', 'x': 76, 'y': 64, 'label': '1B'}, {'t': 'player', 'x': 66, 'y': 60, 'label': 'R'}, {'t': 'cone', 'x': 63, 'y': 57, 'label': ''}],
                            'arrows': [{'from': [50, 68], 'to': [50, 88], 'kind': 'ball'}, {'from': [50, 90], 'to': [73, 66], 'kind': 'ball'}, {'from': [66, 60], 'to': [71, 65], 'kind': 'run'}]}},
}


BASEBALL_ONLY = ['p1_target', 'p1_balance', 'p1_21', 'u_kid_pitch', 'u_leads', 'u_dropped_third']


def apply_sources(drills):
    by = {r['id']: r for r in SOURCES}
    for d in drills:
        r = by.get(d['id'])
        if r:
            d['title'] = r['title'] or d['title']
            d['setup'] = r['setup'] or d['setup']
            d['run'] = r['run'] or d['run']
            d['source'] = {'name': r['source_name'], 'url': r['source_url'], 'says': r.get('source_says') or ''}
            d['diagram'] = r.get('diagram')
            d['checked'] = r['verdict']
        for k, v in OVERRIDES.get(d['id'], {}).items():
            d[k] = v
        assert d.get('source'), d['id']
        d.setdefault('sport', 'baseball' if d['id'] in BASEBALL_ONLY else 'both')


# The four level crews' drills, quizzes and booklet notes (Dec 23), one
# folder per level under coaching-content/. Each drill is checked here: it
# needs a source it was read from, a sport, a level and a known skill.
CREWS = pathlib.Path(__file__).resolve().parent / 'crews'
if not CREWS.exists():
    CREWS = pathlib.Path('/mnt/project-files/coaching-content')
SKIPPED = []
BOOKLET_DOCS = {}


def _norm(d, lvl):
    src = d.get('source') or {'name': d.get('source_name'), 'url': d.get('source_url'), 'says': d.get('source_says')}
    if not src or not src.get('url') or not src.get('name'):
        return None, 'no source'
    i = d.get('id', '')
    sport = d.get('sport') or ('softball' if re.search(r'^(tbs|mjs|ros|rks|mis)_|_sb_', i) else 'baseball' if re.search(r'^(tbb|mjb|rob|rkb|mib)_|_bb_', i) else 'both')
    levels = d.get('levels') or ([d['level']] if d.get('level') else [lvl])
    levels = [x for x in levels if x in L] or [lvl]
    tags = list(d.get('tags') or [])
    tags = ['at home' if t in ('home', 'at_home') else t for t in tags]
    if d.get('at_home') and 'at home' not in tags:
        tags.append('at home')
    by = d.get('byLevel') or {}
    if isinstance(d.get('at_level'), str):
        by = {levels[0]: d['at_level']}
    return {
        'id': i, 'title': d.get('title') or i, 'skills': [x for x in (d.get('skills') or []) if x in {s[0] for s in SKILLS}],
        'levels': levels, 'minutes': int(d.get('minutes') or 10), 'group': d.get('group') or 'Lines', 'coaches': int(d.get('coaches') or 1),
        'equipment': d.get('equipment') or [], 'setup': d.get('setup') or '', 'run': d.get('run') or [], 'points': d.get('points') or d.get('cues') or [],
        'game': d.get('game') or '', 'byLevel': {k: v for k, v in by.items() if k in levels}, 'links': d.get('links') or [], 'tags': tags,
        'source': {'name': src['name'], 'url': src['url'], 'says': src.get('says') or ''}, 'diagram': d.get('diagram'),
        'checked': d.get('checked') or d.get('verdict') or 'sourced', 'sport': sport if sport in ('baseball', 'softball', 'both') else 'both', 'crew': lvl,
    }, ''


def md_blocks(md):
    # A family booklet in Markdown, as plain blocks the app draws itself:
    # {h1|h2|h3: text}, {p: text}, {li: [text]}. **bold** stays as ** for the app.
    out, li = [], None
    for raw in md.splitlines():
        line = raw.rstrip()
        if not line.strip():
            li = None
            continue
        m = re.match(r'^(#{1,3})\s+(.*)', line)
        if m:
            li = None
            out.append({'h%d' % len(m.group(1)): m.group(2).strip()})
            continue
        m = re.match(r'^\s*(?:[-*]|\d+\.)\s+(.*)', line)
        if m:
            if li is None:
                li = {'li': []}
                out.append(li)
            li['li'].append(m.group(1).strip())
            continue
        if li is not None and raw.startswith('  '):
            li['li'][-1] += ' ' + line.strip()
            continue
        li = None
        if out and 'p' in out[-1]:
            out[-1]['p'] += ' ' + line.strip()
        else:
            out.append({'p': line.strip()})
    return out


def load_crews():
    drills, quiz, booklet = [], {}, {}
    if not CREWS.exists():
        return drills, quiz, booklet
    seen = set()
    for lvl in L:
        root = CREWS / lvl
        if not root.exists():
            continue
        for f in sorted(root.rglob('booklet*.md'), key=lambda f: (len(f.relative_to(root).parts), str(f))):
            sp = 'softball' if 'soft' in f.stem.lower() else 'baseball'
            docs = booklet.setdefault(lvl, {})
            if sp not in docs:
                docs[sp] = md_blocks(f.read_text())
        files = sorted(root.rglob('*.json'), key=lambda f: (len(f.relative_to(root).parts), str(f)))
        for f in files:
            try:
                data = json.loads(f.read_text())
            except Exception as e:
                SKIPPED.append((str(f), 'bad json'))
                continue
            name = f.stem.lower()
            if name.startswith('quiz'):
                sp = 'softball' if 'soft' in name else 'baseball'
                items = data if isinstance(data, list) else data.get('quiz', [])
                ok = [dict(q, sport=sp) for q in items if isinstance(q, dict) and q.get('q') and isinstance(q.get('c'), list) and isinstance(q.get('a'), int) and 0 <= q['a'] < len(q['c'])]
                if ok:
                    quiz.setdefault(lvl, {})[sp] = ok
                continue
            if name.startswith('booklet'):
                continue
            items = data if isinstance(data, list) else (data.get('drills') if isinstance(data, dict) else None)
            if not isinstance(items, list):
                continue
            for d in items:
                if not isinstance(d, dict) or not d.get('id') or not d.get('run'):
                    continue
                if d['id'] in seen:
                    continue
                n, why = _norm(d, lvl)
                if not n:
                    SKIPPED.append((d.get('id'), why))
                    continue
                seen.add(n['id'])
                drills.append(n)
    return drills, quiz, booklet


LABEL_FIXES = json.loads((pathlib.Path(__file__).resolve().parent / 'label_fixes.json').read_text())
ROLE_PROBLEMS = {}
REVIEW_FIXES = json.loads((pathlib.Path(__file__).resolve().parent / 'review_fixes.json').read_text())

SOFTBALL_RULES = json.loads((pathlib.Path(__file__).resolve().parent / 'softball_rules.json').read_text())


def build():
    from roles import legend
    apply_sources(DRILLS)
    crew_drills, crew_quiz, crew_booklet = load_crews()
    have = {d['id'] for d in DRILLS}
    DRILLS.extend(d for d in crew_drills if d['id'] not in have)
    # Diagram labels that match each drill's own words (Dec 23 pass), then a
    # legend on every diagram, built from those words.
    for d in DRILLS:
        f = LABEL_FIXES.get(d['id'])
        if f:
            for k in ('title', 'setup', 'run', 'diagram'):
                if f.get(k):
                    d[k] = f[k]
        p = legend(d)
        if p:
            ROLE_PROBLEMS[d['id']] = p
    # Fine-tooth-comb review fixes (Dec 23): each drill checked against its
    # source; review_fixes.json fixes errors and says what's ours, not the source's.
    for d in DRILLS:
        f = REVIEW_FIXES.get(d['id'])
        if not f:
            continue
        for old, new in f.get('replace', []):
            hit = False
            if old in d['setup']: d['setup'] = d['setup'].replace(old, new); hit = True
            d['run'] = [r.replace(old, new) if old in r else r for r in d['run']]
            hit = hit or any(new in r for r in d['run'])
            for k, v in list(d['byLevel'].items()):
                if old in v: d['byLevel'][k] = v.replace(old, new); hit = True
            pts = d.get('points') or []
            if any(old in x for x in pts): d['points'] = [x.replace(old, new) for x in pts]; hit = True
            assert hit, (d['id'], old)
        for lv, add in f.get('byLevelAdd', {}).items():
            d['byLevel'][lv] = (d['byLevel'].get(lv, '') + ' ' + add).strip()
        if f.get('levels'):
            d['levels'] = f['levels']; d['byLevel'] = {k: v for k, v in d['byLevel'].items() if k in d['levels']}
        if f.get('sport'): d['sport'] = f['sport']
        for old, new in f.get('diagramLabel', []):
            its = [it for it in (d.get('diagram') or {}).get('items', []) if it.get('label') == old]
            assert its, (d['id'], 'diagram label', old)
            for it in its: it['label'] = new
        if f.get('source'): d['source'] = dict(d.get('source') or {}, **f['source'])
        if f.get('adapted'): d['adapted'] = f['adapted']
    assert set(REVIEW_FIXES) <= {d['id'] for d in DRILLS}, set(REVIEW_FIXES) - {d['id'] for d in DRILLS}
    # Softball's own league rules (softball_rules.json). Runs last, so nothing puts baseball's back.
    soft = {d['id']: d for d in DRILLS}
    for i, f in SOFTBALL_RULES['drills'].items():
        d = soft[i]
        # 'sport': 'both' opens a drill one sport had alone; only a shared drill can carry softball's words.
        assert 'softball' not in f or f.get('sport', d['sport']) == 'both', (i, d['sport'])
        assert set(f.get('softball', {}).get('byLevel', {})) <= set(d['levels']), i
        d.update(f)
    for lv in LEVELS:
        lv.update(SOFTBALL_RULES['levels'].get(lv['id'], {}))
    for lv, f in SOFTBALL_RULES['booklet'].items():
        BOOKLET[lv]['softball'].update(f)
    for lvl, by in crew_quiz.items():
        mine = QUIZ.get(lvl, [])
        keep = [q for q in mine if (q.get('sport') or 'both') not in by and not ((q.get('sport') or 'both') == 'both' and len(by) == 2)]
        if len(by) == 1:  # only one sport came in: ours stay for the other
            sp = list(by)[0]
            keep = [dict(q, sport=('softball' if sp == 'baseball' else 'baseball')) if not q.get('sport') else q for q in mine if q.get('sport') != sp]
        QUIZ[lvl] = keep + by.get('baseball', []) + by.get('softball', [])
    global BOOKLET_DOCS
    BOOKLET_DOCS = crew_booklet
    skill_ids = {s[0] for s in SKILLS}
    by_id = {d['id']: d for d in DRILLS}
    assert len(by_id) == len(DRILLS), 'duplicate drill id'
    for d in DRILLS:
        for s in d['skills']:
            assert s in skill_ids, (d['id'], s)
        for lv in d['levels']:
            assert lv in L, (d['id'], lv)
        assert set(d['byLevel']) <= set(d['levels']), (d['id'], set(d['byLevel']) - set(d['levels']))
    for lv in LEVELS:
        for x in lv['headStartDrills']:
            assert x in by_id, x
    # Every skill a level works on has 2 or 3 drills at that level.
    tiers = {t['id']: t for t in TIERS}
    report = []
    for lv in LEVELS:
        req = tiers[lv['towardTier']]['requires'] if lv['towardTier'] else [s[0] for s in SKILLS]
        work = list(dict.fromkeys(lv['core'] + req + lv['alsoHere'] + lv['headStart']))
        for s in work:
            n = [d['id'] for d in DRILLS if s in d['skills'] and lv['id'] in d['levels'] and not d['id'].startswith('ev_')]
            report.append((lv['id'], s, len(n)))
            assert len(n) >= (1 if s in lv['headStart'] else 2), (lv['id'], s, n)
        for s in lv['core']:
            n = [d['id'] for d in DRILLS if s in d['skills'] and lv['id'] in d['levels']]
            assert len(n) >= 3, ('core needs 3+', lv['id'], s, n)
    for lv, b in BOOKLET.items():
        for x in b['offSeason']:
            assert x in by_id and lv in by_id[x]['levels'], (lv, x)
    for lv, qs in QUIZ.items():
        for q in qs:
            assert 0 <= q['a'] < len(q['c'])
    for lv, plans in SEASON.items():
        for p in plans:
            for s in p['focus']:
                assert s in skill_ids
    return {
        'version': 1,
        'source': 'Skills and tiers: LYBS Dashboard, Season > Development (starter catalogue, word for word). Rules: MAC League division rules in data/rules-seed.json for baseball, North Central Mass Softball (NCMS) for softball. Drills: first drafts for the Director of Development to replace.',
        'domains': DOMAINS,
        'skills': [{'id': a, 'domain': b, 'label': c, 'look': d} for a, b, c, d in SKILLS],
        'tiers': TIERS,
        'levels': LEVELS,
        'drills': DRILLS,
        'season': SEASON,
        'message': MESSAGE,
        'guide': GUIDE,
        'quiz': QUIZ,
        'booklet': BOOKLET,
        'bookletDocs': BOOKLET_DOCS,
        # All-Star tournament play where it differs from the regular season (tourney.json).
        # 2027 winter clinic plans (clinic/build.py writes clinics-2027.json).
        'clinics': json.loads((pathlib.Path(__file__).resolve().parent / 'clinics-2027.json').read_text()),
        'tourney': {k: v for k, v in json.loads((pathlib.Path(__file__).resolve().parent / 'tourney.json').read_text()).items() if not k.startswith('_')},
    }, report


if __name__ == '__main__':
    data, report = build()
    out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else str(pathlib.Path(__file__).resolve().parents[2] / 'data' / 'drill-layer.json'))
    out.write_text(json.dumps(data, indent=1, ensure_ascii=False) + '\n')
    print(out, len(data['drills']), 'drills')
    lo = min(r[2] for r in report)
    print('fewest drills for any level skill:', lo, [r for r in report if r[2] == lo][:6])
    from collections import Counter
    print('drills by sport:', Counter(d['sport'] for d in data['drills']), 'crew drills:', Counter(d.get('crew') for d in data['drills'] if d.get('crew')))
    print('skipped:', len(SKIPPED), SKIPPED[:8])
    print('label problems left:', len(ROLE_PROBLEMS), list(ROLE_PROBLEMS.items())[:8])
    for lv in data['levels']:
        for sp in ('baseball', 'softball'):
            ds = [d for d in data['drills'] if lv['id'] in d['levels'] and d['sport'] in (sp, 'both')]
            core = {c: sum(1 for d in ds if c in d['skills']) for c in lv['core']}
            thin = [x['id'] for x in data['skills'] if sum(1 for d in ds if x['id'] in d['skills']) < 2]
            print(f"  {lv['id']:8} {sp:8} drills {len(ds):3}  core {core}  under-2 skills: {thin}")
