// Run: node tests/parser.test.js
const assert = require('assert');
const { parseTask } = require('../web/parser.js');

const NOW = new Date(2026, 11, 11, 8, 30); // Friday 11 Dec 2026, 08:30
const P = (s) => parseTask(s, NOW, { monthFirst: false });

const cases = [
  ['Call bank tomorrow at 11am', { title: 'Call bank', due: '2026-12-12', time: '11:00' }],
  ['Call bank tomorrow at 11 a.m.', { title: 'Call bank', due: '2026-12-12', time: '11:00' }],
  ['Remind me to pay rent on Monday', { title: 'Pay rent', due: '2026-12-14', time: null }],
  ['Finish the report by 5 p.m. urgent', { title: 'Finish the report', due: '2026-12-11', time: '17:00', priority: 'high' }],
  ['Meeting with Ravi next Monday at 3', { title: 'Meeting with Ravi', due: '2026-12-14', time: '15:00' }],
  ['Gym in the morning', { title: 'Gym', due: '2026-12-11', time: '09:00' }],
  ['Buy groceries', { title: 'Buy groceries', due: null, time: null, status: 'todo' }],
  ['Submit tax form on 15th December', { title: 'Submit tax form', due: '2026-12-15' }],
  ['Doctor appointment December 3', { title: 'Doctor appointment', due: '2027-12-03' }],
  ['Write blog post starting now', { title: 'Write blog post', status: 'doing', due: '2026-12-11' }],
  ['Pay electricity bill in 3 days', { title: 'Pay electricity bill', due: '2026-12-14' }],
  ['Renew passport in two weeks', { title: 'Renew passport', due: '2026-12-25' }],
  ['Call mom tonight', { title: 'Call mom', due: '2026-12-11', time: '20:00' }],
  ['Team call at 15:30', { title: 'Team call', due: '2026-12-11', time: '15:30' }],
  ['Team call at 3:30', { title: 'Team call', time: '15:30' }],
  ['Wake up 06:30', { title: 'Wake up', time: '06:30', due: '2026-12-12' }],
  ['Dentist 9am', { title: 'Dentist', due: '2026-12-11', time: '09:00' }],
  ['Dentist at 8am', { title: 'Dentist', due: '2026-12-12', time: '08:00' }],
  ['Plan trip this weekend', { title: 'Plan trip', due: '2026-12-12' }],
  ['Clean garage next week', { title: 'Clean garage', due: '2026-12-14' }],
  ['Send invoice 20/12', { title: 'Send invoice', due: '2026-12-20' }],
  ['Wash car and then wax it', { title: 'Wash car and then wax it', due: null }],
  ['Movie night with friends', { title: 'Movie night with friends', time: null }],
  ['Log in', { title: 'Log in' }],
  ['Read chapter 3.15', { title: 'Read chapter 3.15', time: null }],
  ['Call John at one', { title: 'Call John', time: '13:00', due: '2026-12-11' }],
  ['Submit report by friday', { title: 'Submit report', due: '2026-12-11' }],
  ['Submit report next friday', { title: 'Submit report', due: '2026-12-18' }],
  ['Call the plumber tomorrow morning', { title: 'Call the plumber', due: '2026-12-12', time: '09:00' }],
  ['Pick up kids monday evening', { title: 'Pick up kids', due: '2026-12-14', time: '18:00' }],
  ['Pay bills at 7 in the evening', { title: 'Pay bills', time: '19:00', due: '2026-12-11' }],
  ['Lunch with Priya at noon', { title: 'Lunch with Priya', time: '12:00', due: '2026-12-11' }],
  ['Fix the bug ASAP', { title: 'Fix the bug', priority: 'high' }],
  ['Pay bill!!', { title: 'Pay bill', priority: 'high' }],
  ['Read 10 pages', { title: 'Read 10 pages', time: null, due: null }],
  ['Meet at the sun bar', { title: 'Meet at the sun bar', due: null, time: null }],
  ['Project review on 2027-01-05', { title: 'Project review', due: '2027-01-05' }],
  ['add a task to book train tickets for tomorrow', { title: 'Book train tickets', due: '2026-12-12' }],
  ['Buy milk.', { title: 'Buy milk' }],
  ['the day after tomorrow submit form', { title: 'Submit form', due: '2026-12-13' }],
  // repeats
  ['Gym every Monday', { title: 'Gym', due: '2026-12-14', time: null, repeat: '1w' }],
  ['gym every monday at 7am', { title: 'Gym', due: '2026-12-14', time: '07:00', repeat: '1w' }],
  ['Pay rent every month', { title: 'Pay rent', due: '2026-12-11', repeat: '1m11' }],
  ['Pay rent every month on the 5th', { title: 'Pay rent', due: '2027-01-05', repeat: '1m5' }],
  ['Pay rent on the 31st of every month', { title: 'Pay rent', due: '2026-12-31', repeat: '1m31' }],
  ['every 5th of the month pay rent', { title: 'Pay rent', due: '2027-01-05', repeat: '1m5' }],
  ['Take medicine every day at 8am', { title: 'Take medicine', due: '2026-12-12', time: '08:00', repeat: '1d' }],
  ['Take medicine every day at 9am', { title: 'Take medicine', due: '2026-12-11', time: '09:00', repeat: '1d' }],
  ['Walk every morning', { title: 'Walk', due: '2026-12-11', time: '09:00', repeat: '1d' }],
  ['Water plants every other day', { title: 'Water plants', due: '2026-12-11', repeat: '2d' }],
  ['Water plants daily', { title: 'Water plants', due: '2026-12-11', repeat: '1d' }],
  ['Stand-up every weekday at 10', { title: 'Stand-up', due: '2026-12-11', time: '10:00', repeat: 'w12345' }],
  ['Yoga every Tuesday and Thursday at 6pm', { title: 'Yoga', due: '2026-12-15', time: '18:00', repeat: 'w24' }],
  ['Yoga every mon, wed and fri evening', { title: 'Yoga', due: '2026-12-11', time: '18:00', repeat: 'w135' }],
  ['Take the bins out on Tuesdays', { title: 'Take the bins out', due: '2026-12-15', repeat: '1w' }],
  ['Back up files every 2 weeks', { title: 'Back up files', due: '2026-12-11', repeat: '2w' }],
  ['Back up files every two weeks starting Monday', { title: 'Back up files', due: '2026-12-14', repeat: '2w' }],
  ['Wish Asha happy birthday every 5 March', { title: 'Wish Asha happy birthday', due: '2027-03-05', repeat: '1y5' }],
  ['Clean the car every weekend', { title: 'Clean the car', due: '2026-12-12', repeat: 'w06' }],
  // not repeats
  ['Send the daily report', { title: 'Send the daily report', due: null, repeat: null }],
  ['Read the weekly newsletter tomorrow', { title: 'Read the weekly newsletter', due: '2026-12-12', repeat: null }],
  ['Thank everyone', { title: 'Thank everyone', repeat: null }],
  ['Check every page of the brand book', { title: 'Check every page of the brand book', repeat: null }],
  ['Buy everyday shoes', { title: 'Buy everyday shoes', repeat: null }],
  ['Practise every day until Friday', { due: '2026-12-11', repeat: null }],
  ['Call the bank every 2 hours', { repeat: null }],
];

let fails = 0;
for (const [input, want] of cases) {
  const got = P(input);
  try {
    for (const k of Object.keys(want)) assert.strictEqual(got[k], want[k], k);
    console.log('  ok   ' + input);
  } catch (e) {
    fails++;
    console.log('  FAIL ' + input + '\n       want ' + JSON.stringify(want) + '\n       got  ' + JSON.stringify(got));
  }
}

// The next day of a repeating task: the same cases as the Android app and String Wall
const { repeatAfter, repeatText } = require('../web/parser.js');
const series = require('./repeat.json').cases;
for (const [rep, due, after, next] of series) assert.strictEqual(repeatAfter(rep, due, after), next, [rep, due, after].join(' '));
assert.deepStrictEqual([['1w', '2026-12-14'], ['w135'], ['w12345'], ['2w'], ['1m5'], ['1d'], [null]].map((x) => repeatText(...x)),
  ['Every Monday', 'Every Mon, Wed and Fri', 'Every weekday', 'Every 2 weeks', 'Every month', 'Every day', '']);
console.log(`All ${series.length} repeat cases passed`);

// US-style dates
assert.strictEqual(parseTask('Send invoice 12/20', NOW, { monthFirst: true }).due, '2026-12-20');

console.log(fails ? `\n${fails} of ${cases.length} failed` : `\nAll ${cases.length} parser cases passed`);
process.exit(fails ? 1 : 0);
