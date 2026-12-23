"""Coach guide, kid quizzes and family booklet content for LYBS Coaching."""

MESSAGE = ('Try your best every time, and keep getting better. We want every player giving their best effort, '
           'and we want every player growing a little every week, so they are ready for the next level when they get there.')

GUIDE = [
    {'id': 'g_shape', 'title': 'The shape of a good practice', 'icon': '🧭', 'points': [
        'Start with a game the minute kids arrive, so early kids have fun and nobody stands around.',
        'Warm up and play catch every single practice. It is the most important 15 minutes.',
        'Pick 2 or 3 skills for the day, not 8. Do each one in a short drill, then move on.',
        'Finish with something game-like: a scrimmage or a competition.',
        'End with a short huddle: one thing we did well, one thing for next time.',
    ]},
    {'id': 'g_long', 'title': 'How long is too long', 'icon': '⏱️', 'points': [
        'T-Ball: 45 to 60 minutes total, drills of 8 to 10 minutes.',
        'Rookies: 60 to 75 minutes, drills of 10 to 12 minutes.',
        'Minors and Majors: 75 to 90 minutes, drills of 12 to 15 minutes.',
        'If kids start drifting, the drill is too long. Switch it, even if the clock says otherwise.',
        'Put a water break in every 20 to 30 minutes, more on hot days.',
    ]},
    {'id': 'g_talk', 'title': 'Talk less, rep more', 'icon': '🗣️', 'points': [
        'Explain a drill in under a minute. Show it, then let them try it.',
        'Give one coaching point at a time, in a few words. "Glove down early."',
        'Save the long talk for never. Kids learn by doing.',
        'Talk to a player during the drill, not the whole team in a circle.',
    ]},
    {'id': 'g_lines', 'title': 'No long lines', 'icon': '🚫', 'points': [
        'No more than 3 or 4 kids in any line. If there are more, make another line.',
        'Use more balls. A bucket for each coach keeps everyone moving.',
        'With 3 or more coaches, run stations and rotate every 10 to 15 minutes.',
        'Ask a parent to help run a station. A simple drill with a helper beats a long line with a coach.',
    ]},
    {'id': 'g_engage', 'title': 'Keep kids engaged', 'icon': '🎉', 'points': [
        'Make drills a game: keep score, race the clock, beat last practice.',
        'Learn every name in the first practice and use them.',
        'Praise effort out loud. Fix things quietly, one on one.',
        'Let kids try every position. Young players are still finding what they love.',
        'Celebrate the try, not only the result. A good try that misses still deserves a "nice!".',
    ]},
    {'id': 'g_develop', 'title': 'Effort and development', 'icon': '📈', 'points': [
        'Effort matters, and so does getting better. Expect both.',
        'Know what the next level asks for. The Level tab lists it, straight from the league\'s standard.',
        'Late in the season, give kids who are moving up a head start on next level skills.',
        'Push every player a little past comfortable, every practice.',
    ]},
    {'id': 'g_safety', 'title': 'Safety basics', 'icon': '⛑️', 'points': [
        'Helmets on for anyone batting, running bases or coaching bases as a player.',
        'Space hitting stations so no one can walk into a swing.',
        'Use soft balls or tennis balls for young players and new drills.',
        'Count every pitch a pitcher throws, practice included, and follow the pitch count rules.',
        'Water for everyone, and stop for lightning.',
    ]},
    {'id': 'g_first', 'title': 'First practice checklist', 'icon': '✅', 'points': [
        'Bring: bases, a bucket of balls, cones, tees, helmets, first aid kit, water.',
        'Meet the families for 5 minutes: when practice is, how to reach you, what to bring.',
        'Ask families to mark Going or Not going on each practice in Team Schedule.',
        'Run one of the season plans so you are not building from scratch.',
    ]},
]

# Kid quizzes. Answers follow the rules in data/rules-seed.json and the
# Dashboard skills. "a" is the index of the right choice.
QUIZ = {
    'tball': [
        {'q': 'You hit the ball. Which base do you run to?', 'c': ['First base', 'Third base', 'Back to the dugout'], 'a': 0},
        {'q': 'When you run to first, what do you do at the bag?', 'c': ['Stop before it', 'Run hard right through it', 'Jump on it'], 'a': 1},
        {'q': 'In T-Ball, how many bases do you run at a time?', 'c': ['One base at a time', 'All of them', 'None'], 'a': 0},
        {'q': 'Where does your glove go for a ground ball?', 'c': ['Down on the ground, out in front', 'Up by your face', 'Behind your back'], 'a': 0},
        {'q': 'When you throw, what do you point at your target?', 'c': ['Your glove', 'Your foot', 'Your hat'], 'a': 0},
        {'q': 'What do you wear when you bat?', 'c': ['A helmet', 'Sunglasses', 'Nothing special'], 'a': 0},
        {'q': 'A teammate misses a ball. What do you say?', 'c': ['"Next one!"', 'Nothing', '"Oh no!"'], 'a': 0},
    ],
    'rookies': [
        {'q': 'Can you steal a base in Rookies?', 'c': ['Yes, any time', 'No, not in Rookies', 'Only second base'], 'a': 1},
        {'q': 'On a hit, how many bases can a runner take?', 'c': ['Only one', 'Up to two', 'As many as they want'], 'a': 1},
        {'q': 'Who pitches in the first half of the Rookies season?', 'c': ['A coach', 'The other team\'s players', 'Nobody, it is a tee'], 'a': 0},
        {'q': 'Who pitches from the middle of the season on?', 'c': ['Kids', 'Coaches only', 'Parents'], 'a': 0},
        {'q': 'You hit it to the outfield. What do you do at first?', 'c': ['Stop on the bag', 'Make a turn and look for the ball', 'Run back home'], 'a': 1},
        {'q': 'The pitch is way over your head. Swing or take?', 'c': ['Swing hard', 'Take it, it is a ball', 'Close your eyes'], 'a': 1},
        {'q': 'Before you step in to hit, who do you look at?', 'c': ['The third-base coach', 'The crowd', 'The pitcher\'s shoes'], 'a': 0},
        {'q': 'Is bunting allowed in Rookies?', 'c': ['Yes', 'No'], 'a': 0},
        {'q': 'When do kids start pitching in Rookies?', 'c': ['Halfway through the season', 'Never', 'Only in the playoffs'], 'a': 0},
    ],
    'minors': [
        {'q': 'Who pitches in Minors?', 'c': ['Coaches', 'Kids, the whole season', 'A pitching machine'], 'a': 1},
        {'q': 'Why do coaches count every pitch a pitcher throws?', 'c': ['To keep pitchers\' arms healthy', 'To win a prize', 'It doesn\'t matter'], 'a': 0},
        {'q': 'When can a runner leave the base?', 'c': ['Any time', 'When the pitch crosses the plate', 'Only on a hit'], 'a': 1},
        {'q': 'Which base can you NOT steal?', 'c': ['First base', 'Second base', 'Third base'], 'a': 0},
        {'q': 'Close play at second, third or home. What do you have to do?', 'c': ['Slide or avoid the tag', 'Run into the fielder', 'Stop and walk back'], 'a': 0},
        {'q': 'You have two strikes. What changes?', 'c': ['Swing bigger', 'Choke up and swing at anything close', 'Never swing'], 'a': 1},
        {'q': 'Runner on first only. Besides first, which base has a force out?', 'c': ['Second', 'Third', 'Home'], 'a': 0},
        {'q': 'A ground ball is hit to first base. Where does the right fielder go?', 'c': ['Stay still', 'Back up first base', 'Run to the dugout'], 'a': 1},
        {'q': 'You are on first and the pitch gets past the catcher. What do you do?', 'c': ['Go to second', 'Stay put no matter what', 'Run back to home'], 'a': 0},
        {'q': 'How far is the pitcher from home plate in Minors baseball?', 'c': ['42 feet', '46 feet', '60 feet'], 'a': 1, 'sport': 'baseball'},
        {'q': 'How far is the pitcher from home plate in 10U softball?', 'c': ['35 feet', '46 feet', '60 feet'], 'a': 0, 'sport': 'softball'},
        {'q': 'What kind of pitching do softball pitchers use?', 'c': ['Windmill, underhand', 'Overhand', 'Sidearm'], 'a': 0, 'sport': 'softball'},
    ],
    'majors': [
        {'q': 'Can you take a lead off the base in Majors?', 'c': ['Yes', 'No'], 'a': 0, 'sport': 'baseball'},
        {'q': 'Strike three is dropped and first base is empty. What does the batter do?', 'c': ['Walk to the dugout', 'Run to first', 'Ask the umpire'], 'a': 1, 'sport': 'baseball'},
        {'q': 'Strike three is dropped, a runner is on first and there is one out. Can the batter run?', 'c': ['Yes', 'No, the batter is out'], 'a': 1, 'sport': 'baseball'},
        {'q': 'Runners on first and second, one out, an easy pop-up in the infield. What is it?', 'c': ['Infield fly, the batter is out', 'A free base', 'A do-over'], 'a': 0, 'sport': 'baseball'},
        {'q': 'How long are the base paths in Majors?', 'c': ['60 feet', '70 feet', '90 feet'], 'a': 1, 'sport': 'baseball'},
        {'q': 'Who pitches in 12U softball?', 'c': ['Kids, windmill', 'Coaches', 'A machine'], 'a': 0, 'sport': 'softball'},
        {'q': 'Fly ball to the outfield, one out, you are on third. What do you do?', 'c': ['Tag up and go after the catch', 'Run as soon as it is hit', 'Stay no matter what'], 'a': 0},
        {'q': 'You are ahead 3-0. The pitch is at your ankles. Swing?', 'c': ['Yes, swing at everything', 'No, wait for your pitch'], 'a': 1},
        {'q': 'Who has priority on a fly ball between the center fielder and the left fielder?', 'c': ['The center fielder', 'The left fielder', 'Whoever is shorter'], 'a': 0},
    ],
}

# The family booklet: a few printed pages per level.
BOOKLET = {
    'tball': {
        'welcome': 'T-Ball is where it starts: catching, throwing, hitting and running, and having fun with a team.',
        'offSeason': ['tbs_home_my_fly', 'home_tee', 'k_tennis_knees', 'ev_catch'],
        'inSeason': 'Pick two of the home drills and do 10 minutes, a few times a week.',
    },
    'rookies': {
        'welcome': 'Rookies starts with coaches pitching and moves to kids pitching halfway through, so players are ready for Minors.',
        'offSeason': ['k_wall_tennis', 'home_tee', 'ev_catch', 'p1_balance'],
        'inSeason': 'Play catch with a grown-up a few times a week, and keep up the wall ball.',
        'softball': {'welcome': '8U starts with coaches pitching and moves to kids pitching windmill halfway through, so players are ready for 10U.',
                     'pitching': 'Kids start pitching windmill halfway through 8U, and every 10U game is kid pitch. Any player who wants to pitch can start now with easy catch and the arm circle. Keep it short: arms need rest.'},
        'pitching': 'Kids start pitching halfway through Rookies, and every Minors game is kid pitch. Any player who wants to pitch can start now with the balance drill and easy catch. Keep it short: arms need rest.',
    },
    'minors': {
        'welcome': 'Minors is live pitching, stealing and sliding. Players learn where the play is before the ball comes.',
        'offSeason': ['k_wall_tennis', 'home_tee', 'ev_catch', 'p1_balance'],
        'inSeason': 'Ten minutes of catch every day you don\'t have a game or practice. Pitchers: count every throw.',
        'softball': {'welcome': '10U is live windmill pitching, stealing and sliding. Players learn where the play is before the ball comes.',
                     'pitching': '10U is kid pitch all season. Pitchers work on the windmill motion and hitting a target, and follow the league\'s pitching limits.'},
        'pitching': 'Minors is kid pitch all season. Pitchers work on the balance drill and hitting a target, count every throw, and follow the rest days in the league\'s pitch count rules.',
    },
    'majors': {
        'welcome': 'Majors is the full game: leads, the dropped third strike and playing without the coach telling you where to go.',
        'offSeason': ['k_wall_tennis', 'home_tee', 'ev_catch', 'p1_balance'],
        'inSeason': 'Long toss and wall ball between games. Pitchers: follow your rest days.',
        'softball': {'welcome': '12U is the full game, and players play without the coach telling them where to go.',
                     'pitching': 'Pitchers keep working on the windmill, a target, and the rest the league\'s limits call for.'},
        'pitching': 'Pitchers keep working from the 50-foot mound: balance, a target, and every rest day the pitch count rules call for.',
    },
}
