/* Made-up league for the accounts tests: seven fields, T-ball included. */
const L = require('./lib.cjs');
const FIELDS = {
  'fitz-softball': ['8u-sb-red', '8u-sb-blue', '10u-sb-red', '10u-sb-blue', '10u-sb-white'],
  'marshall-upper': ['12u-sb-red', '12u-sb-blue', '16u-sb'],
  'marshall-lower': ['majors-a', 'majors-b', 'majors-c'],
  mcnally: ['minors-a', 'minors-b', 'minors-c', 'minors-d'],
  'fitz-baseball': ['rookies-a', 'rookies-b', 'rookies-c'],
  'passios-tball-1': ['tball-a', 'tball-b', 'tball-c', 'tball-d'],
  'passios-tball-2': ['tball-a', 'tball-b', 'tball-c', 'tball-d'],
};
const DIV = { '8u': '8U Softball', '10u': '10U Softball', '12u': '12U Softball', '16u': '16U Softball', majors: '12U / Majors', minors: 'Minors', rookies: 'Rookies', tball: 'Coed T-Ball' };
async function seed() {
  await L.db("PUT", "", null); await L.loadRules();
  const teams = {}, fields = {};
  for (const f of Object.keys(FIELDS)) { fields[f] = { live: true }; teams[f] = {}; FIELDS[f].forEach(t => { teams[f][t] = { name: t.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()), division: DIV[t.split('-')[0]] }; }); }
  await L.db('PUT', 'fieldSched', { fields, teams });
  await L.db('PUT', 'accessAdmins', { [L.ekey('admin@example.com')]: true });
}
const invite = async (email, team, role = 'coach') => { const rec = { teamId: team, role, email, invitedByName: 'Admin', createdAt: Date.now() }, k = L.ekey(email);
  return L.db('PATCH', '', { [`invites/${k}/${team}`]: rec, [`invitesByTeam/${team}/${k}`]: rec }, L.token('adminU', 'admin@example.com')); };
module.exports = { seed, invite, FIELDS };
