// Focused regressions: share links, provenance, city comparability and MBM basis.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSync } from 'esbuild';

const out = mkdtempSync(join(tmpdir(), 'nw-scenarios-'));
let checks = 0;
const ok = (name) => { checks++; console.log('ok', name); };
try {
  buildSync({ stdin: { contents: `
    export * from './src/components/budget/scenario';
    export * from './src/lib/layers';
    export { formatPeriod } from './src/lib/format';
    export * from './src/model/shortlist';
    export { scoreCity, findCities, defaults } from './src/model/finder';
    export { withMunicipalities } from './src/data/explorer';
    export { index as coreIndex } from './src/data/core';
    export * from './src/lib/navigation';
    export * from './src/components/compare/measures';
    export { mbmScale, mbmMonthly } from './src/model/budget';
  `, resolveDir: process.cwd(), loader: 'ts' }, outfile: join(out, 'checks.mjs'),
  bundle: true, format: 'esm', platform: 'node', define: { 'import.meta.env': '{}' }, logLevel: 'error' });
  const { compareMunicipalities, municipalValue, evidence, allAreas, scoreCity, findCities, defaults, coreIndex, withMunicipalities, DEFAULT_SCENARIO, encodeScenario, decodeScenario, hasSharedNumbers, publicBudgetParams, stripSharedNumbers, sanitizeScenario, parseAmount, mbmInfo, mbmCaveat, buildModel,
    mbmScale, buildLayerCatalog, resolveLayer, buildMeasures, buildMetricLayer, buildWageLayer, buildRentShareLayer, bestWorst, withNavigationContext, formatPeriod } = await import(join(out, 'checks.mjs'));
  const recipient = { ...DEFAULT_SCENARIO, income: 9000, savings: 100000, noc: '21231',
    rent: { key: 'toronto|1 bedroom', value: 999 }, mbm: { food: 700 }, user: { childcare: 2000 }, oneTime: { travel: 4000 } };
  const sender = { ...DEFAULT_SCENARIO, placeId: 'toronto', household: 2, unit: '2 bedroom', noc: '31301' };
  const shared = encodeScenario(sender);
  assert.equal(shared.get('scenario'), '1');
  assert.deepEqual(decodeScenario(shared, recipient), sender);
  assert.deepEqual(decodeScenario(shared, DEFAULT_SCENARIO), sender);
  ok('complete shared scenario is independent of recipient localStorage');

  const legacy = new URLSearchParams('place=toronto&hh=2&unit=2br&income=3000');
  const decodedLegacy = decodeScenario(legacy, recipient);
  assert.deepEqual(decodedLegacy.user, {});
  assert.deepEqual(decodedLegacy.mbm, {});
  assert.deepEqual(decodedLegacy.oneTime, {});
  assert.equal(decodedLegacy.savings, null);
  assert.equal(decodedLegacy.rent, null);
  assert.equal(decodedLegacy.income, 3000);
  ok('legacy complete links reset omitted expenses and missing amounts');

  const navigation = new URLSearchParams('place=vancouver&noc=31301&unit=studio');
  assert.equal(hasSharedNumbers(navigation), false);
  const navScenario = decodeScenario(navigation, recipient);
  assert.deepEqual(navScenario.user, recipient.user);
  assert.equal(navScenario.noc, '31301');
  assert.equal(navScenario.unit, 'Studio');
  assert.match(withNavigationContext('/compare?compare=toronto,vancouver', navigation), /noc=31301/);
  assert.match(withNavigationContext('/budget?place=toronto', navigation), /unit=studio/);
  assert.doesNotMatch(withNavigationContext('/compare', navigation), /income|savings/);
  ok('ordinary navigation preserves public context without importing a complete scenario');

  const student = { ...sender, student: true, income: 4321, savings: 65000,
    study: { ...DEFAULT_SCENARIO.study, level: 'graduate', biometrics: 'family', reserve: false, familySize: 8,
      tuition: { province: 'ON', placeId: 'toronto', level: 'graduate', value: 23456 }, books: 123 } };
  const studentNav = publicBudgetParams(student);
  assert.equal(studentNav.get('student'), '1');
  assert.equal(hasSharedNumbers(studentNav), false);
  assert.doesNotMatch(studentNav.toString(), /4321|65000|23456|123|st_|hh=/);
  assert.deepEqual(decodeScenario(studentNav, student), student);
  assert.equal(decodeScenario(studentNav, recipient).savings, recipient.savings);
  const complete = encodeScenario(student);
  assert.deepEqual(decodeScenario(complete, recipient), student);
  assert.deepEqual(decodeScenario(encodeScenario(sender), student), sender);
  assert.doesNotMatch(withNavigationContext('/budget', complete), /st_|income|savings|hh=/);
  stripSharedNumbers(complete);
  assert.equal(complete.get('student'), '1');
  assert.equal(hasSharedNumbers(complete), false);
  assert.deepEqual(sanitizeScenario({}).study, DEFAULT_SCENARIO.study);
  assert.equal(decodeScenario(new URLSearchParams('student=1&st_geo=NS&st_tuition=99&st_tuition_level=nonsense'), recipient).study.tuition, null);
  ok('student modes navigate privately, preserve legacy scenarios and round-trip only through explicit Share');

  for (const [text, expected] of [['$12,345.50', 12345.5], ['12\u00a0345,50 $', 12345.5],
    ['12\u202f345,50', 12345.5], ['12 345 678,50', 12345678.5], ['75,50', 75.5], ['75.50', 75.5],
    ['1,234,567', 1234567], ['12,345', 12345], ['0,00', 0], ['.50', 0.5], [',50', 0.5], [' ', null]]) {
    assert.deepEqual(parseAmount(text), { value: expected }, text);
  }
  for (const text of ['1,23,456', '12,34.50', '1 2 345,50', '12 345,5,0', '12.345,50', '1$23', '$12$', '-75', '1,000,000,000.01']) {
    assert.equal(parseAmount(text).value, null, text);
    assert.ok(parseAmount(text).error, text);
  }
  ok('English and French Canadian monetary inputs preserve cents and reject malformed grouping');

  const inactive = { ...student, study: { ...student.study, tuition: { province: 'NS', placeId: 'halifax', level: 'undergraduate', value: 29871 } } };
  for (const link of [encodeScenario(inactive), encodeScenario(inactive, { placeIds: ['halifax', 'toronto'] }),
    encodeScenario({ ...inactive, study: { ...inactive.study, level: 'undergraduate' } }, { placeIds: ['toronto'] })]) {
    assert.doesNotMatch(link.toString(), /29871|st_geo|st_place|st_tuition/);
    assert.equal(decodeScenario(link, recipient).study.tuition, null);
  }
  const compared = { ...inactive, placeId: 'vancouver', study: { ...inactive.study, level: 'undergraduate' },
    rent: { key: 'toronto|2 bedroom', value: 2109 } };
  const comparison = encodeScenario(compared, { placeIds: ['halifax', 'toronto'] });
  assert.doesNotMatch(comparison.toString(), /vancouver/);
  const received = decodeScenario(comparison, recipient);
  assert.deepEqual(received.study, compared.study);
  assert.deepEqual(received.rent, compared.rent);
  assert.deepEqual(compared.study.tuition, inactive.study.tuition);
  ok('sharing serializes only applied tuition and rent for the selected Budget or Compare places');

  const places = JSON.parse(readFileSync('public/data/places.json', 'utf8'));
  const chosen = ['toronto', 'vancouver', 'calgary', 'whitehorse'].map((id) => places.find((p) => p.id === id));
  const roomScenario = decodeScenario(new URLSearchParams('place=toronto&unit=room'), recipient);
  assert.equal(roomScenario.unit, 'Room');
  assert.equal(publicBudgetParams(roomScenario).get('unit'), 'room');
  assert.equal(encodeScenario(roomScenario).has('rent'), false);
  const roomOverride = { ...roomScenario, rent: { key: 'toronto|Room', value: 1000 } };
  assert.deepEqual(decodeScenario(encodeScenario(roomOverride), DEFAULT_SCENARIO), roomOverride);
  const examples = [['room', 'Room', 950], ['studio', 'Studio', 1500], ['1br', '1 bedroom', 1800]];
  const metrics = examples.map(([slug, unitType]) => ({
    id: `rent_asking_${slug}`, label: `Asking rent, ${unitType}`, shortLabel: `Asking rent, ${unitType}`,
    mapLayer: true, category: 'housing', dims: { family: 'rent_asking', unitType }, unit: 'CAD_month',
    sourceIds: ['statcan-test'], periodType: 'quarter', higherIs: 'worse',
  }));
  const catalog = buildLayerCatalog(metrics);
  assert.equal(resolveLayer(catalog, 'rent_asking', 'room').metric.id, 'rent_asking_room');
  assert.equal(resolveLayer(catalog, null, null).metric.id, 'rent_asking_1br');
  const cells = new Map(metrics.map(({ id }, i) => [id, { placeId: 'toronto', metricId: id, value: examples[i][2],
    period: '2026-Q2', geo: chosen[0].geo.cma, sourceId: 'statcan-test' }]));
  const housing = { metrics, places: chosen, obsIndex: new Map([['toronto', cells]]) };
  assert.equal(buildModel(housing, chosen[0], roomScenario).rent.value, 950);
  assert.deepEqual(buildMeasures(housing, 'Room', null, undefined).map(m => m.id), ['rent_asking_room']);
  cells.delete('rent_asking_room');
  assert.equal(buildModel(housing, chosen[0], roomScenario).rent.value, null);
  assert.equal(buildModel(housing, chosen[0], roomOverride).rent.value, 1000);
  ok('rooms are distinct from studios and apartment overrides in Explore, Budget, Compare and share links');

  const metric = { id: 'test_unemployment', label: 'Unemployment', unit: 'percent', higherIs: 'worse', sourceIds: ['statcan-test'], basis: 'seasonally adjusted', periodType: 'month' };
  const observations = chosen.map((p, i) => ({ placeId: p.id, metricId: metric.id, value: i + 4, period: '2026-09',
    geo: p.id === 'whitehorse' ? p.geo.province : p.geo.cma, sourceId: 'statcan-test', flags: p.id === 'whitehorse' ? ['provincial_value'] : [] }));
  const index = () => new Map(observations.map((o) => [o.placeId, new Map([[metric.id, o]])]));
  let layer = buildMetricLayer(metric, chosen, index());
  assert.equal(layer.data.get('whitehorse').shown, 7);
  assert.equal(layer.data.get('whitehorse').value, null);
  assert.equal(layer.counts.ranked, 3);
  assert.equal(bestWorst('worse', [layer.data.get('toronto'), layer.data.get('whitehorse')]).best.size, 0);
  ok('territory context stays visible and never participates in city ranking');

  observations[2].period = '2025-09';
  layer = buildMetricLayer(metric, chosen, index());
  assert.equal(layer.data.get('calgary').status, 'other_period');
  assert.equal(layer.data.get('calgary').value, null);
  assert.equal(layer.counts.ranked, 2);
  observations[2].period = '2026-09';
  observations[2].methodology = 'Different survey';
  layer = buildMetricLayer(metric, chosen, index());
  assert.equal(layer.data.get('calgary').status, 'not_comparable');
  ok('reference periods and methodologies use separate ranking cohorts');

  const wageTable = { sourceId: 'jobbank', referencePeriod: 'Edition, not a cell period', geos: {}, byNoc: { '31301': {} }, metadata: { '31301': {} } };
  for (const [i, place] of chosen.slice(0, 3).entries()) {
    const geo = place.geo.economicRegions[0];
    wageTable.geos[geo.id] = geo;
    wageTable.byNoc['31301'][geo.id] = [20, i === 2 ? 60000 : 30, 40, i === 2 ? 1 : 0];
    wageTable.metadata['31301'][geo.id] = { referencePeriod: ['2021', '2023-2024', '2024'][i], methodology: 'Published source methodology' };
  }
  const wage = buildWageLayer(wageTable, { noc: '31301', title: 'Registered nurses' }, chosen);
  assert.equal(wage.data.get('toronto').period, '2021');
  assert.equal(wage.data.get('vancouver').period, '2023-2024');
  assert.equal(wage.data.get('calgary').shownUnit, 'CAD_year');
  assert.equal(wage.data.get('toronto').shownUnit, 'CAD_hour');
  assert.equal(wage.counts.ranked, 0);
  assert.equal(buildRentShareLayer(layer, wage, { noc: '31301', title: 'Registered nurses' }, chosen).counts.ranked, 0);
  delete wageTable.metadata;
  assert.equal(buildWageLayer(wageTable, { noc: '31301', title: 'Registered nurses' }, chosen).data.get('toronto').period, null);
  ok('individual wage periods and units survive; edition never substitutes missing metadata');

  const wagePeriods = '2021; 2024-2025; 2025';
  assert.equal(formatPeriod(wagePeriods), wagePeriods);
  assert.equal(formatPeriod('2024-2025 (survey data; updated 2026-11-18)'), '2024-2025 (survey data; updated 2026-11-18)');
  assert.equal(formatPeriod('2025-Q4 to 2026-Q2 (quarterly)'), 'Q4 2025 to Q2 2026 (quarterly)');
  assert.equal(formatPeriod('2026-11-18'), 'Nov 18, 2026');
  assert.equal(formatPeriod('2024-2025'), '2024–2025');
  ok('freshness labels retain all wage periods, publisher notes and dates');

  assert.equal(mbmScale(60000, 5, 5), 60000);
  assert.equal(mbmScale(60000, 1, 4), 30000);
  assert.ok(Math.abs(mbmScale(60000, 1, 5) - 60000 / Math.sqrt(5)) < 1e-8);
  const iq = places.find((p) => p.id === 'iqaluit');
  const mbmObs = { value: 60000, period: '2025', referenceHouseholdSize: 5 };
  const core = { obsIndex: new Map([['iqaluit', new Map([['cost_mbm_food', mbmObs]])]]) };
  assert.equal(mbmInfo(core, iq, 5)[0].estimate, 5000);
  ok('Nunavut data reference household is applied in the actual budget adapter');
  assert.match(mbmCaveat([], iq), /Inuusiqattiarniq/);
  assert.match(mbmCaveat([{ obs: { note: 'ASSUMPTION: area' } }], chosen[0]), /assumption/);
  const manual = { ...DEFAULT_SCENARIO, income: 3000, savings: 12000, rent: { key: '|1 bedroom', value: 1500 },
    mbm: { food: 420, clothing: 50, transport: 0, communication: 80, other: 250 }, user: { utilities: 140.5 } };
  assert.deepEqual(decodeScenario(encodeScenario(manual), recipient), manual);
  assert.equal(encodeScenario(manual, { placeIds: ['toronto'] }).has('rent'), false);
  const model = buildModel(core, null, manual);
  assert.equal(model.result.monthlySpending, 2440.5);
  assert.equal(model.result.monthlyBalance, 559.5);
  assert.equal(model.rent.overridden, true);
  ok('manual budget accepts unassigned rent and separate utilities, scoped to the correct share link');

  const buyer = { ...manual, buying: true, itemizedTransport: true,
    mbm: { ...manual.mbm, transport: 950 },
    user: { ...manual.user, mortgage: 1800, property_tax: 300, home_insurance: 100, upkeep: 200,
      transit: 123.5, car_payment: 300, auto_insurance: 120, driving: 200, childcare: 500, children: 100, medical: 70 },
    oneTime: { down_payment: 8000, closing: 1200, travel: 500, deposit: 1000 } };
  const owned = buildModel(core, null, buyer).result;
  assert.equal(owned.monthlySpending, 4754);
  assert.equal(owned.monthlyBalance, -1754);
  assert.equal(owned.savingsAfterArrival, 2300);
  assert.deepEqual(owned.runwayWithIncome, { kind: 'months', months: 2300 / 1754 });
  assert.deepEqual(owned.runwayNoIncome, { kind: 'months', months: 2300 / 4754 });
  assert.equal(owned.breakdown.some(l => l.id === 'transport' || l.id === 'rent'), false);
  const rented = { ...buyer, buying: false, itemizedTransport: false };
  const back = buildModel(core, null, rented).result;
  assert.equal(back.monthlySpending, 4060.5);
  assert.equal(back.oneTimeTotal, 1500);
  ok('buying and itemized travel replace rent, deposits and basket transportation, including manual overrides');

  for (const scenario of [buyer, rented]) {
    const params = encodeScenario(scenario);
    const received = decodeScenario(params, recipient);
    assert.deepEqual(buildModel(core, null, received).result, buildModel(core, null, scenario).result);
    for (const key of ['rent', 'm_transport', 'o_deposit']) assert.equal(params.has(key), !scenario.buying);
    for (const key of ['u_mortgage', 'u_transit', 'o_down_payment']) assert.equal(params.has(key), scenario.buying);
    stripSharedNumbers(params);
    assert.deepEqual(params, publicBudgetParams(scenario));
    assert.deepEqual(decodeScenario(params, scenario), scenario);
  }
  ok('inactive alternatives stay private and ordinary navigation preserves ownership and travel choices');

  const missing = buildModel(core, null, { ...buyer, user: { ...buyer.user, transit: undefined, mortgage: undefined }, oneTime: {} }).result;
  assert.equal(missing.missingRequiredRecurring.length, 2);
  assert.equal(missing.missingOneTime.length, 2);
  assert.equal(missing.monthlyBalance, null);
  assert.equal(missing.oneTimeTotal, null);
  assert.equal(missing.runwayWithIncome.kind, 'unknown');
  const cash = buildModel(core, null, { ...buyer, user: { ...buyer.user, mortgage: 0, transit: 0 }, oneTime: { down_payment: 12001, closing: 0 } }).result;
  assert.equal(cash.monthlyBalance, 169.5);
  assert.equal(cash.runwayWithIncome.kind, 'exhausted');
  ok('ownership and transit need explicit amounts, allow zero and respect upfront cash shortfalls');

  const incomplete = buildModel({ ...core, metrics: [] }, iq, { ...manual, rent: { key: 'iqaluit|1 bedroom', value: 1500 }, mbm: {} });
  assert.equal(incomplete.result.missingRequiredRecurring.length, 4);
  assert.equal(incomplete.result.monthlyBalance, null);
  assert.equal(incomplete.result.runwayWithIncome.kind, 'unknown');
  assert.equal(incomplete.result.runwayNoIncome.kind, 'unknown');
  ok('missing basket components block full totals and both runway estimates');

  const values = { budget: 0.25, outlook: 0.75, transit: 1, winter: 0 };
  const full = scoreCity(values, defaults);
  assert.equal(full.score, 45);
  for (const id of Object.keys(defaults)) {
    const partial = scoreCity({ ...values, [id]: null }, defaults);
    assert.ok(partial.score <= full.score);
    assert.equal(partial.coverage, 100 - defaults[id] * 10);
    assert.equal(partial.parts.find(part => part.id === id).points, 0);
  }
  assert.deepEqual(scoreCity(values, { budget: 0, outlook: 0, transit: 0, winter: 0 }), { coverage: 0, score: 0, parts: [] });
  ok('missing finder observations retain their weight and cannot increase scores');

  const load = name => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'));
  const snapshot = coreIndex({}, places, load('metrics'), load('observations'), []);
  const advertised = 'statcan-46-10-0092-01';
  const rentalSnapshot = JSON.parse(readFileSync('src/data/municipal-rents.json', 'utf8'));
  const addTowns = releaseDate => withMunicipalities(coreIndex({}, places, load('metrics'), load('observations'), [
    { id: advertised, releaseDate },
  ]));
  const towns = addTowns(rentalSnapshot.asking.released);
  const localRent = (id, unit, rent) => buildModel(towns, towns.placeById.get(id), { ...DEFAULT_SCENARIO, unit, rent });
  for (const place of towns.places.filter(p => p.tier === 'extended')) {
    const section = rentalSnapshot.byCsd[place.geo.principalCsd.id];
    if (!section?.asking) continue;
    for (const [id, cell] of Object.entries(section.asking)) {
      const item = towns.obsIndex.get(place.id).get('rent_asking_' + id);
      if (!towns.metricById.has('rent_asking_' + id)) continue;
      assert.equal(item.value, cell.value);
      assert.equal(item.period, rentalSnapshot.asking.period);
      assert.equal(item.geo.dguid, section.censusDguid);
      assert.equal(item.flags.includes('use_with_caution'), cell.quality === 'E');
    }
  }
  if (rentalSnapshot.asking.released === '2026-09-09') {
    const nanaimo = localRent('nanaimo', '1 bedroom');
    assert.equal(nanaimo.rent.value, 1740);
    assert.equal(nanaimo.rent.sourced.geo.dguid, '2021S0503938');
    assert.equal(nanaimo.rent.sourced.sourceId, advertised);
    assert.equal(nanaimo.rent.sourced.period, rentalSnapshot.asking.period);
    assert.ok(nanaimo.result.missingRequiredRecurring.length > 0);
    assert.equal(localRent('nanaimo', '1 bedroom', { key: 'nanaimo|1 bedroom', value: 1510 }).rent.value, 1510);
    assert.equal(localRent('nanaimo', '2 bedroom', { key: 'nanaimo|1 bedroom', value: 1510 }).rent.value, 2080);
    assert.equal(localRent('nanaimo', 'Studio').rent.value, null);
    assert.equal(localRent('saguenay', '2 bedroom').rent.value, null);
    assert.equal(localRent('tofino', '1 bedroom').rent.value, null);
    assert.ok(localRent('trois-rivieres', '1 bedroom').rent.sourced.flags.includes('use_with_caution'));
    const townRent = buildMeasures(towns, '1 bedroom', null).find(m => m.id === 'rent_asking_1br').data.get('nanaimo');
    assert.equal(townRent.qualifier, 'Whole Nanaimo CMA');
    assert.equal(townRent.status, 'not_comparable');
    assert.equal(townRent.shown, 1740);
    assert.equal(townRent.value, null);
  }
  assert.equal(addTowns('2099-01-01').obsIndex.get('nanaimo').has('rent_asking_1br'), false);
  ok('whole-CMA asking rents inform editable budgets without filling gaps or changing municipal rankings');

  const family = { ...DEFAULT_SCENARIO, household: 3, income: 4300, user: { childcare: 350 }, noc: '21231' };
  const matches = findCities(snapshot, family, defaults, load('outlooks'));
  assert.ok(matches.some(c => c.reason?.includes('Rent')));
  assert.ok(matches.some(c => !c.reason && c.outlook));
  for (const c of matches) {
    assert.equal(c.model.result.monthlyBalance, buildModel(snapshot, c.place, family).result.monthlyBalance);
    const criterion = c.parts.find(part => part.id === 'outlook');
    assert.equal(criterion.points, c.outlook?.rating >= 2 ? 30 : 0);
    assert.equal(criterion.available, Boolean(c.outlook));
    if (c.outlook) assert.equal(c.outlook.geo.level, 'economic_region');
    if (!c.reason) assert.notEqual(c.model.result.monthlyBalance, null);
  }
  const short = findCities(snapshot, { ...family, savings: 100, oneTime: { travel: 200 } }, defaults);
  assert.ok(short.every(c => c.reason));
  ok('finder matches Budget, excludes missing costs and arrival shortfalls, and skips provincial outlooks');

  const expanded = withMunicipalities(coreIndex({}, places, load('metrics'), load('observations'), load('sources')), load('study/municipal'));
  const couple = sanitizeScenario({
    ...family, placeId: 'calgary', childCount: 1, noc: '21222', secondNoc: '42202', savings: 25000,
    earners: [{ gross: 82000, startMonth: 2 }, { gross: 45000, startMonth: 4 }],
    taxYear: 2027, unit: '2 bedroom', autoDeposit: true, oneTime: { travel: 2100 },
  });
  const paired = findCities(expanded, couple, defaults, load('outlooks'));
  const choice = id => paired.find(c => c.place.id === id);
  const calgary = choice('calgary').model;
  assert.equal(calgary.year.months[0].income, 0);
  assert.equal(calgary.year.months[1].income, calgary.year.months[2].income);
  assert.ok(calgary.year.months[3].income > calgary.year.months[2].income);
  assert.equal(calgary.year.months[3].income, calgary.inputs.takeHomeMonthly);
  assert.equal(calgary.result.savingsAfterArrival, 25000 - 2100 - calgary.rent.value);
  assert.notEqual(calgary.inputs.takeHomeMonthly, choice('toronto').model.inputs.takeHomeMonthly);
  for (const { place, model, roles, parts } of paired) {
    assert.deepEqual(model, buildModel(expanded, place, couple), place.id);
    const outlook = parts.find(p => p.id === 'outlook');
    assert.equal(roles.length, 2);
    assert.equal(outlook.points, 15 * roles.filter(r => r.outlook?.rating >= 2).length);
    if (!model.year) continue;
    let cents = Math.round(100 * model.result.savingsAfterArrival);
    let minimum = cents;
    for (const row of model.year.months) {
      cents += Math.round(row.income * 100) - Math.round(row.spending * 100);
      minimum = Math.min(minimum, cents);
      assert.equal(row.savings, cents / 100);
    }
    assert.equal(model.year.finalSavings, cents / 100);
    assert.equal(model.year.requiredSavings, (2500000 - minimum) / 100);
  }
  const outlookOnly = { ...defaults, budget: 0, outlook: 1, transit: 0, winter: 0 };
  const partial = findCities(expanded, { ...couple, secondNoc: '99999' }, outlookOnly, load('outlooks'));
  assert.ok(partial.some(c => c.coverage === 50 && c.score === 50));
  assert.ok(partial.every(c => c.coverage <= 50 && c.score <= 50));
  const privateBudget = encodeScenario(couple);
  for (const route of ['/plan', '/jobs/careers', '/family', '/immigration/explorer', '/budget', '/compare', '/find-my-city']) {
    const url = withNavigationContext(route, privateBudget);
    assert.doesNotMatch(url, /82000|45000|25000|2100|fy_|savings|income|childcare|hh=/);
  }
  const receivedCouple = decodeScenario(privateBudget, recipient);
  assert.deepEqual(buildModel(expanded, choice('calgary').place, receivedCouple).year, calgary.year);
  stripSharedNumbers(privateBudget);
  assert.equal(hasSharedNumbers(privateBudget), false);
  assert.deepEqual(decodeScenario(privateBudget, couple), couple);
  ok('family plans preserve local pay, two-role scoring, first-year cash and link privacy across all cities');
  const household = findCities(expanded, DEFAULT_SCENARIO, defaults);
  const covered = household.filter(c => !c.reason);
  const newPlaces = household.filter(c => !snapshot.placeById.has(c.place.id));
  assert.equal(newPlaces.length, 112);
  const municipalities = newPlaces.map(c => c.place);
  const municipalLayer = id => buildMetricLayer(expanded.metricById.get(id), municipalities, expanded.obsIndex);
  const permits = load('study/permits').municipal.byPlace;
  const permitRates = municipalLayer('study_permits_per_1000');
  for (const { id } of municipalities) {
    const flow = permits[id];
    assert.equal(permitRates.data.get(id).rank !== undefined, flow.per1000.low !== null && !flow.wideRange, id);
  }
  assert.equal(municipalLayer('rent_cmhc_avg_1br').counts.ranked, 0);
  ok('municipal Study rates rank separately while CMHC comparisons stay metropolitan');
  const cma = household.find(c => c.place.id === 'nanaimo');
  assert.equal(household.length, 143);
  assert.equal(covered.length, 36);
  assert.equal(covered.filter(c => !snapshot.placeById.has(c.place.id)).length, 10);
  assert.equal(cma.model.mbm[0].obs.geo.id, '49');
  assert.equal(cma.model.rent.sourced.geo.dguid, '2021S0503938');
  assert.equal(cma.transit.geo.dguid, '2021A00055921007');
  assert.ok(covered.includes(cma));
  assert.equal(newPlaces.find(c => c.place.id === 'campbellton').model.mbm[0].obs, null);
  assert.ok(newPlaces.some(c => c.reason?.includes('Rent') && c.model.mbm[0].obs));
  assert.ok(covered.every(c => c.model.result.missingRequiredRecurring.length === 0));
  for (const { place, transit, parts } of household) {
    const observations = expanded.obsIndex.get(place.id);
    const metro = observations.get('commute_transit_share');
    const expected = metro?.geo.level === 'cma' ? metro : observations.get('municipal_transit_share');
    assert.equal(transit, expected, place.id);
    assert.equal(transit.period, '2021');
    const part = parts.find(p => p.id === 'transit');
    assert.equal(part.points, Math.min(1, transit.value / 25) * part.max);
  }
  const survey = { ...DEFAULT_SCENARIO, rentBasis: 'cmhc' };
  const stock = (place, unit = '1 bedroom') => buildModel(expanded, expanded.placeById.get(place), { ...survey, unit });
  const surveySource = 'cmhc-rms-' + rentalSnapshot.cmhc.period.slice(0, 4);
  const edition = expanded.sourceById.get(surveySource);
  const aligned = edition?.releaseDate === rentalSnapshot.cmhc.released && edition.referencePeriod.startsWith(rentalSnapshot.cmhc.period);
  for (const { place } of newPlaces) {
    const row = rentalSnapshot.byCsd[place.geo.principalCsd.id];
    const table = expanded.obsIndex.get(place.id);
    if (!aligned || !row || row.coverage) {
      assert.equal(table.has('rent_cmhc_avg_1br'), false);
      continue;
    }
    for (const [key, expected] of Object.entries({ ...row.stock, vacancy: row.vacancy })) {
      if (key === 'total') continue;
      const cell = table.get(key === 'vacancy' ? 'rent_vacancy_rate' : 'rent_cmhc_avg_' + key);
      assert.equal(cell.value, expected.value);
      assert.equal(cell.period, rentalSnapshot.cmhc.period);
      assert.equal(cell.sourceId, surveySource);
      assert.equal(cell.geo.dguid, row.censusDguid);
      assert.equal(cell.flags.includes('suppressed'), expected.quality === '**');
      assert.equal(cell.flags.includes('use_with_caution'), expected.quality === 'd');
      assert.equal(cell.flags.includes('regional_value'), cell.geo.level !== 'csd');
    }
  }
  for (const change of [{ releaseDate: '2099-01-01' }, { referencePeriod: '2099-10' }]) {
    const sources = load('sources').map(source => source.id === surveySource ? { ...source, ...change } : source);
    const stale = withMunicipalities(coreIndex({}, places, load('metrics'), load('observations'), sources));
    assert.equal(stale.obsIndex.get('nanaimo').has('rent_cmhc_avg_1br'), false);
    assert.equal(stale.obsIndex.get('nanaimo').has('rent_vacancy_rate'), false);
    assert.ok(stale.obsIndex.get('nanaimo').has('rent_asking_1br'));
  }
  ok('survey areas, release dates, quality, suppression and vacancy values survive the join');
  if (aligned && edition.releaseDate === '2026-12-08') {
    const expected = { Studio: 82, '1 bedroom': 95, '2 bedroom': 95, '3 bedroom+': 83, Room: 0 };
    for (const [unit, count] of Object.entries(expected)) {
      const results = findCities(expanded, { ...survey, unit }, defaults);
      const eligible = results.filter(row => !row.reason);
      assert.equal(eligible.length, count, unit);
      for (const { place, model } of eligible) {
        assert.equal(model.rent.sourced.sourceId, surveySource);
        assert.equal(model.result.monthlySpending, stock(place.id, unit).result.monthlySpending);
        assert.ok(model.mbm.every(line => line.estimate !== null));
      }
    }
    if (rentalSnapshot.asking.released === '2026-09-09') {
      assert.equal(covered.length, 36);
      assert.equal(stock('nanaimo').rent.reference.value, 1740);
      assert.equal(stock('nanaimo').rent.value, 1563);
      assert.equal(Math.round(cma.model.result.monthlySpending - stock('nanaimo').result.monthlySpending), 177);
      assert.equal(stock('windsor', '3 bedroom+').rent.value, null);
      assert.ok(stock('windsor', '3 bedroom+').rent.reference);
    }
    assert.equal(stock('brandon').rent.value, 860);
    assert.equal(stock('brandon').rent.sourced.geo.dguid, '2021S0504610');
    assert.equal(household.find(c => c.place.id === 'brandon').model.rent.value, null);
    assert.equal(stock('terrace').rent.value, null);
    assert.match(stock('terrace').rent.missingWhy, /suppressed/i);
    assert.equal(stock('campbellton').rent.value, null);
    assert.equal(stock('gaspe').rent.value, 727);
    assert.ok(stock('gaspe').result.missingRequiredRecurring.length > 0);
    assert.equal(expanded.obsIndex.get('canmore').get('rent_vacancy_rate').value, 0);
    const compareSurvey = buildMeasures(expanded, '1 bedroom', { noc: '31301', title: 'Nurses' }, wageTable, 'rent_cmhc_avg');
    const rentSurvey = compareSurvey.find(m => m.id === 'rent_cmhc_avg_1br');
    assert.equal(rentSurvey.data.get('corner-brook').qualifier, 'Whole Corner Brook CA');
    assert.equal(rentSurvey.data.get('corner-brook').value, null);
    assert.equal(rentSurvey.data.get('corner-brook').shown, 814);
    assert.equal(rentSurvey.data.get('gaspe').value, null);
    const shareSurvey = compareSurvey.find(m => m.id === 'rent_share');
    assert.match(shareSurvey.data.get('toronto').reason, /CMHC average rent/);
    assert.match(shareSurvey.data.get('toronto').calc, /1,748/);
    assert.ok(shareSurvey.sourceIds.includes(surveySource));
  }
  ok('Finder, Budget and Compare use the selected series, including when the other series has data');
  const custom = { ...survey, placeId: 'nanaimo', income: 5678, rent: { key: 'nanaimo|1 bedroom|cmhc', value: 1234 } };
  const own = buildModel(expanded, cma.place, custom);
  assert.equal(own.rent.value, 1234);
  assert.equal(own.inputs.recurring[0].sourceId, undefined);
  assert.equal(buildModel(expanded, cma.place, { ...custom, rentBasis: 'asking' }).rent.overridden, false);
  assert.equal(buildModel(expanded, cma.place, { ...custom, unit: 'Studio' }).rent.overridden, false);
  assert.equal(buildModel(expanded, chosen[0], custom).rent.overridden, false);
  const rentLink = encodeScenario(custom);
  assert.deepEqual(decodeScenario(rentLink, recipient), custom);
  assert.equal(encodeScenario({ ...custom, rentBasis: 'asking' }).has('rent'), false);
  assert.equal(decodeScenario(legacy, custom).rentBasis, 'asking');
  assert.equal(sanitizeScenario({ rentBasis: 'unknown' }).rentBasis, 'asking');
  for (const target of ['/budget', '/find-my-city', '/compare']) {
    const href = withNavigationContext(target, rentLink);
    assert.match(href, /rentBasis=cmhc/);
    assert.doesNotMatch(href, /rent=|income=|1234|5678/);
  }
  ok('manual rents stay keyed to place, unit and basis and enter links only on explicit sharing');

  const principal = compareMunicipalities(expanded, 'renter_cost_burden');
  assert.equal(principal.filter(c => !c.reason).length, 143);
  assert.equal(principal.every((v, i) => !i || v.value.value >= principal[i - 1].value.value), true);
  const toronto = expanded.placeById.get('toronto');
  const original = expanded.obsIndex.get('toronto').get('renter_cost_burden');
  for (const substitution of [{ period: '2016' }, { geo: toronto.geo.cma }, { value: null }, { flags: ['suppressed'] }]) {
    expanded.obsIndex.get('toronto').set('renter_cost_burden', { ...original, ...substitution });
    assert.equal(municipalValue(expanded, toronto, 'renter_cost_burden'), null);
  }
  expanded.obsIndex.get('toronto').set('renter_cost_burden', original);
  ok('budget benchmarks and municipal Census comparisons each use the correct geography and period');
  const filters = { ...allAreas, provider: 75, csi: true, school: true };
  const context = { care: { provider: 80 }, safety: { overall: 50, canada: 70 } };
  assert.equal(evidence(expanded, cma.place, context, filters).reason, null);
  assert.ok(evidence(expanded, cma.place, { ...context, care: null }, filters).reason);
  assert.ok(evidence(expanded, cma.place, { ...context, safety: null }, filters).reason);
  assert.ok(evidence(expanded, toronto, { ...context, care: { provider: 74 } }, filters).reason);
  assert.ok(evidence(expanded, toronto, { ...context, safety: { overall: 75, canada: 70 } }, filters).reason);
  assert.ok(evidence(expanded, expanded.placeById.get('tofino'), context, filters).reason);
  assert.equal(evidence(expanded, expanded.placeById.get('tofino'), { care: null, safety: null }, allAreas).reason, null);
  ok('active filters require evidence and never treat missing data as an advantage');

  console.log(`${checks} scenario/comparability checks passed`);
} finally {
  rmSync(out, { recursive: true, force: true });
}
