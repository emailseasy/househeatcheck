/**
 * All user-facing report content in one place (structured so a French set can
 * be added later without touching rendering). Tone rules from the PRD: hedged
 * ranges, "based on your data", never a verdict, never false precision.
 * Template functions receive PRE-FORMATTED strings and return plain text.
 */

export const sections = {
  heatingNeed: 'Your home’s heating need',
  capacity: 'Required capacity and typical size class',
  backup: 'Backup heat recommendation',
  cooling: 'Cooling comfort check',
  duct: 'Airflow and duct risk',
  questions: 'Questions to ask contractors',
  checklist: 'Installation day checklist',
};

export const report = {
  eyebrow: 'HeatCheck report',
  title: 'What your electricity data says about heat pump sizing',
  lede: (nDays, range) =>
    `Based on ${nDays} full days of your own electricity use and outdoor temperatures (${range}), ` +
    `here is how much heat your home likely needs, what size class to shop in, and what to verify with contractors. ` +
    `Every number below is an estimate from your data — use it to ask better questions, not to replace a contractor’s load calculation.`,

  heatingNeed: {
    intro: (loadRange, tdes) =>
      `At your design temperature of ${tdes} (roughly the coldest weather your heating must handle), ` +
      `your home likely needs ${loadRange} of heat to hold its indoor temperature. ` +
      `This comes from how your electricity use rose as it got colder outside, with your everyday non-heating use subtracted.`,
    slope: (wPerC) =>
      `Your home loses about ${wPerC} of heat for every extra degree of cold — that slope, not house size, is what sizes a heat pump.`,
    balance: (t) => `Above about ${t} outdoors, your home needed essentially no heating.`,
    sensIntro:
      'Design temperature is the biggest single assumption. Here is your estimated heating need across nearby design temperatures:',
    sensCaption: (tdes) => `Your location’s design temperature: ${tdes}. Rows show how the estimate moves if you size for milder or harsher cold.`,
    crossCheckOk: (n) =>
      `Sanity check: on your ${n} coldest recorded days, the heat your home actually used stayed consistent with this line.`,
    crossCheckFlag: (n) =>
      `Caution: on your ${n} coldest recorded days, actual use disagreed noticeably with the fitted line — treat the range below as less certain and mention this to contractors.`,
    how: {
      title: 'How we calculated this',
      steps: [
        'We kept only complete days (24 valid hourly readings) and summed each day’s electricity use.',
        'Days averaging 14–20 °C outdoors set your everyday non-heating baseline.',
        'For days at or below 10 °C, we fit a line: daily use vs. outdoor temperature.',
        'Extending that line to your design temperature, minus the baseline, gives the heating need.',
      ],
      errorSources:
        'The range reflects: the spread in your baseline (25th–75th percentile), the fit’s statistical uncertainty at the design temperature, differences between your winters, and your data-quality tier.',
    },
  },

  capacity: {
    lead: (range, btuh) =>
      `Look for equipment that can deliver about ${range} (${btuh}) at your design temperature. This is the number that matters — ask for it in writing.`,
    tonAid: (tonLabel) =>
      `As a shopping aid, that heating output often corresponds to quotes in the ${tonLabel} nominal class. Treat this as a starting point, not a verdict.`,
    notTons:
      'Nominal “tons” rate cooling, not cold-weather heating. Two units of the same tonnage can differ widely in heat output at −15 °C. Never judge a proposal by its tonnage.',
    compare:
      'For every unit proposed, ask for its published heating output at 5 °F / −15 °C and at your design temperature, and compare those numbers — not the tonnage — against the capacity above.',
    tier: {
      strong: 'Your data quality is Strong: two full winters of hourly data with weather well below freezing, so this range is as trustworthy as this method gets.',
      usable: 'Your data quality is Usable: there is a clear heating signal, but the estimate extrapolates further than ideal — the range has been widened accordingly.',
      weak: 'Your data quality is Weak: few truly cold days were available, so the range is wide. Treat it as a rough guide and lean on contractor measurement.',
    },
  },

  backup: {
    intro:
      'Cold-climate heat pumps in this region are normally installed with electric backup heat. Needing backup is not a design failure — it covers the deepest cold snaps, defrost cycles, recovery after setbacks, and keeps you warm if the heat pump ever faults.',
    emergency: (minKw, recKw) =>
      `Full backup (“Emergency Heat”): elements totalling ${recKw} can carry your entire estimated heating need with the heat pump off. ` +
      `${minKw} is the minimum that covers the point estimate; the recommendation rounds up from the top of your range to a standard element size.`,
    supplemental:
      'Supplemental heat while the heat pump runs — the strips that top up output in deep cold — depends on the specific unit’s output at your design temperature. That cannot be computed from usage data alone: ask each contractor to state it in writing (see question 2).',
    peaks: (raw6, raw24, heat6) =>
      `Context from your data: your household’s highest sustained whole-house draw was ${raw6} over 6 hours (cold-snap mornings) and ${raw24} over a full day. ` +
      `Restricted to freezing weather and with everyday use removed, the 6-hour heating peak was about ${heat6}.`,
    peaksCaveat:
      'Whole-house peaks include the water heater, cooking and other appliances — your single highest hours happened even in mild weather — so peaks are shown for context, never used directly to size equipment. Do not let anyone oversize the heat pump for short peaks: heat pump plus backup covers them together.',
    peaksDaily: 'Recovery peaks need hourly data, so this part is omitted for daily-only data — it cannot be estimated honestly from daily totals.',
  },

  cooling: {
    intro: 'A heat pump sized for heating is often larger than your cooling need. Oversized cooling short-cycles: it cools the air fast but runs too briefly to dehumidify, which feels clammy in humid summers.',
    signal: (year, delta) =>
      `In summer ${year}, hot days (≥22 °C average) used about ${delta} more electricity per day than mild days — a modest cooling load.`,
    noSignal: 'Your data shows no clear summer cooling signal (no central AC use, or too few hot days), so we cannot estimate cooling demand from it.',
    oversizeNote: (tons) =>
      `If you shop in the ${tons} class for heating, ask each contractor how the unit will behave in cooling: variable-speed (inverter) units can run low and dehumidify well; single-stage units of that size likely cannot.`,
    ask: 'Ask: “At this size, what is the lowest cooling output the unit can modulate down to, and will it dehumidify our house on a humid July day?”',
  },

  duct: {
    intro: (cfm, tons) =>
      `A ${tons} system typically needs on the order of ${cfm} of airflow. Whether your existing ducts can deliver that quietly is a measurement question, not a catalog question.`,
    riskLine: (trunk, fpm, risk) => `${trunk} trunk: estimated air speed ${fpm} — ${risk} risk.`,
    riskMeaning: {
      low: 'comfortable margin at this size',
      moderate: 'workable, but worth verifying before committing',
      high: 'likely noisy and restrictive at this size — a smaller unit or duct changes may be needed',
    },
    noDims:
      'You did not enter duct trunk dimensions, so no velocity estimate is shown. If you can measure your main supply and return trunks (width × height), re-run this report — it is a two-minute check that catches a common sizing mistake.',
    disclaimer:
      'Final duct suitability must be verified by measurement: ask for Total External Static Pressure (TESP) and delivered CFM after installation — it is on the checklist below.',
  },

  questionsIntro:
    'Bring these to every quote. A good contractor answers all of them without hesitation — in writing.',

  checklistIntro:
    'On installation day, before the crew leaves, walk through this list together. Photograph everything. Nothing here is exotic — it is standard commissioning.',

  disclaimers: [
    'This report estimates whole-house heat loss from your electricity data. It does not replace a room-by-room Manual J load calculation, and it cannot guarantee rebate eligibility, energy savings, contractor quality, or duct suitability.',
    'Get every commitment — sizes, models, backup heat, measurements, prices — in writing. Never approve changes or extra costs verbally.',
  ],
};

/** @type {{q: string, why: string}[]} Per PRD §12 — fixed consumer question list. */
export const contractorQuestions = [
  {
    q: 'What heat pump size range are you proposing, and why?',
    why: 'The answer should reference your home’s heat loss — not just square footage or “what was there before”.',
  },
  {
    q: 'What is the backup electric heat size, and what is the unit’s heating output at our design temperature?',
    why: 'Both numbers in writing. Output at design temperature is the honest capacity figure.',
  },
  {
    q: 'Can the system run Emergency Heat (backup only) if the heat pump fails?',
    why: 'You want heat while waiting for service in February.',
  },
  {
    q: 'What airflow (CFM) will the system need, and can our ducts deliver it?',
    why: 'Compare their number against the duct section of this report.',
  },
  {
    q: 'Will you measure static pressure (TESP) and delivered airflow after installation?',
    why: 'Measurement is the only proof the ducts work with the new unit.',
  },
  {
    q: 'If the ducts cannot deliver the required airflow, what happens — and who pays?',
    why: 'Agree on this before signing, not after the unit is on the pad.',
  },
  {
    q: 'Will you provide the startup / commissioning sheet with recorded values?',
    why: 'Refrigerant charge, temperatures, pressures — documented, not “it’s fine”.',
  },
  {
    q: 'Exactly what does the warranty cover: parts, compressor, labour, refrigerant, diagnostics, travel — and for how long?',
    why: 'Labour and refrigerant are where surprise bills usually live.',
  },
];

/** @type {{item: string, detail: string}[]} Per PRD §13. */
export const installChecklist = [
  { item: 'Startup sheet completed', detail: 'Ask for the filled-in commissioning sheet with measured values.' },
  { item: 'Vacuum and leak test confirmed', detail: 'Evacuation to spec before opening refrigerant valves — ask for the micron reading.' },
  { item: 'Refrigerant charge verified', detail: 'Weighed-in or measured to manufacturer spec, recorded on the sheet.' },
  { item: 'Supply and return air temperatures recorded', detail: 'The temperature difference shows the system is moving heat as designed.' },
  { item: 'Static pressure or airflow measured', detail: 'TESP and delivered CFM — the duct question, answered with numbers.' },
  { item: 'Auxiliary heat tested', detail: 'Watch the backup elements stage on and the supply air warm up.' },
  { item: 'Emergency Heat mode demonstrated', detail: 'Confirm you can run the house on backup alone from the thermostat.' },
  { item: 'Cooling mode tested', detail: 'Even in cool weather, a brief run confirms the reversing valve works.' },
  { item: 'Condensate drain tested', detail: 'Pour water into the pan and watch it drain.' },
  { item: 'Thermostat modes walked through', detail: 'Heat, cool, aux, emergency, fan — and which setback behaviour to use with a heat pump.' },
  { item: 'Serial number photos taken', detail: 'Indoor and outdoor unit nameplates — you need these for warranty and rebates.' },
  { item: 'Warranty registration confirmed', detail: 'Who registers it, when, and get the confirmation email.' },
];

export const gate = {
  title: 'We can’t size from this data — and here’s why that protects you',
  body: [
    'You told us your home is already heated mainly by a heat pump. A heat pump delivers 2–3× more heat than the electricity it consumes, and that ratio changes with outdoor temperature and with how its backup heat stages on.',
    'Without runtime data and the unit’s performance curve, electricity use no longer tells us how much heat your home actually needed — any estimate we produced would be a guess dressed up as a number.',
    'What you can do: a contractor can size from the existing unit’s performance records, or from a Manual J calculation. If your home previously ran on electric resistance heat (furnace, baseboards), upload a bill-data export from that period instead — that data sizes accurately.',
  ],
};

export const insufficient = {
  title: 'Not enough data for a trustworthy estimate yet',
  intro: 'Rather than show you a shaky number, here is exactly what is missing and what to upload next:',
  reasons: {
    'suspected-wrong-units': 'Your daily totals look implausibly large for a home — the file may be in watt-hours or another unit. Re-check the export settings and the units confirmation step.',
    'under-30-days': 'Fewer than 30 complete days of data. Export a longer period — ideally a full winter.',
    'too-few-heating-days': 'Fewer than 10 days at or below 10 °C. Heating analysis needs cold weather in the data — export a period that includes winter months.',
    'no-heating-signal': 'Electricity use does not rise on cold days, which contradicts electric heating. If your home really is electrically heated, re-check the heating type you selected; if it heats with gas, oil or a heat pump, this method cannot size it.',
    'no-baseload': 'No mild-weather days (14–20 °C) to establish your non-heating baseline. Export a period that includes spring or fall.',
  },
};

export const tierLabels = {
  strong: 'Strong',
  usable: 'Usable',
  weak: 'Weak',
  insufficient: 'Insufficient',
};
