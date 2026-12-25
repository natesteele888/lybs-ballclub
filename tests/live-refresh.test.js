// Run: NODE_PATH=<node_modules with jsdom> node tests/live-refresh.test.js
// Someone else's change must not wipe what you've typed or ticked but not
// sent yet. It shows as soon as you move on.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const theirs = p => p.write('fieldSched/slots/fitz-softball/2027-05-06/1730', { team: 'team-b', kind: 'practice', end: '1900', by: 'Sam', at: 1 });
checks('live-refresh', [
  ['a half-typed note stays, and the change shows after', async () => {
    const p = await openPage();
    await p.tap('.ssTabsBottom [data-tab="chat"]');
    await p.type('#ssNote', 'Running ten minutes late');
    await theirs(p); await p.refresh();
    assert.strictEqual(p.q('#ssNote').value, 'Running ten minutes late');
    await p.tap('.ssTabsBottom [data-tab="week"]'); p.w.__at += 5000;
    await p.tap('.ssTabsBottom [data-tab="home"]'); await p.wait(700);
    await p.tap('.ssTabsBottom [data-tab="week"]'); await p.tap('[data-schside="field"]');
    assert.ok(/Thu ?6 ?Full/.test(p.text('.ssMain')), 'Thursday the 6th shows as taken');
    p.close();
  }],
  ['nights off tapped but not saved stay', async () => {
    const p = await openPage();
    await p.tap('.ssTabsBottom [data-tab="more"]'); await p.tap('[data-morepage="off"]');
    await p.tap('[data-offday="2"]'); await theirs(p); await p.refresh();
    assert.ok(p.q('[data-offday="2"]').classList.contains('ssDayOff'));
    await p.tap('[data-saveoff]'); await p.wait(100);
    assert.ok(!p.q('[data-offday][data-new]'), 'saved, so nothing is waiting');
    assert.ok(p.q('[data-offday="2"]').classList.contains('ssDayOff'));
    p.close();
  }],
  ['skills ticked in the practice builder stay', async () => {
    const p = await openPage();
    await p.tap('.ssTabsBottom [data-tab="coach"]'); await p.wait(100);
    await p.tap('[data-csec="plans"]'); await p.tap('[data-seg="build"]');
    const box = p.qa('input[name="bf"]').find(x => !x.checked), id = box.value; box.click();
    await theirs(p); await p.refresh();
    assert.ok(p.q(`input[name="bf"][value="${id}"]`).checked);
    p.close();
  }],
  ['with nothing half done, a change shows right away', async () => {
    const p = await openPage();
    await p.tap('.ssTabsBottom [data-tab="week"]'); await p.tap('[data-schside="field"]');
    await theirs(p); await p.refresh();
    assert.ok(/Thu ?6 ?Full/.test(p.text('.ssMain')));
    p.close();
  }],
]);
