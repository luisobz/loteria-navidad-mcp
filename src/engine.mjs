export const DEFAULT_RESULTS_URL =
  'https://media.agentrepo.dev/loteria/2026-results.json';

const PRIZE_PER_DECIMO_EUR = {
  first: 400_000,
  second: 125_000,
  third: 50_000,
  fourth: 20_000,
  fifth: 6_000,
  pedrea: 100,
};

const EXPECTED_COUNTS = {
  first: 1,
  second: 1,
  third: 1,
  fourth: 2,
  fifth: 8,
  pedrea: 1794,
};

const APPROX_EUR = {
  first: 2_000,
  second: 1_250,
  third: 960,
};

const EXEMPT_PER_DECIMO_EUR = 40_000;
const FIVE_DIGITS = /^[0-9]{5}$/;
const MONEY_PATTERN = /^[0-9]+(?:\.[0-9]{1,2})?$/;

export class LotteryValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LotteryValidationError';
  }
}

export function parseEuroCents(raw) {
  const normalized = String(raw).trim().replace(',', '.');
  if (!MONEY_PATTERN.test(normalized)) {
    throw new LotteryValidationError('Importes inválidos');
  }
  const [whole, frac = ''] = normalized.split('.');
  const cents =
    Number.parseInt(whole, 10) * 100 +
    Number.parseInt(frac.padEnd(2, '0'), 10);
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new LotteryValidationError('Importes inválidos');
  }
  return cents;
}

export function formatCents(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const euros = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${sign}${euros}.${rem}`;
}

function divRoundHalfUp(numerator, denominator) {
  return Math.floor((numerator + Math.floor(denominator / 2)) / denominator);
}

function proportionalCents(perDecimoEur, playedCents) {
  return divRoundHalfUp(perDecimoEur * playedCents, 20);
}

function proportionalTaxCents(perDecimoEur, playedCents) {
  const taxableEur = Math.max(0, perDecimoEur - EXEMPT_PER_DECIMO_EUR);
  if (taxableEur === 0) return 0;
  return divRoundHalfUp(taxableEur * playedCents, 100);
}

function validateSnapshotSchema(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') {
    throw new Error('Snapshot missing');
  }
  if (snapshot.year !== 2026 || !Array.isArray(snapshot.prizes)) {
    throw new Error('Invalid snapshot year or prizes');
  }

  const seen = new Set();
  const counts = {
    first: 0,
    second: 0,
    third: 0,
    fourth: 0,
    fifth: 0,
    pedrea: 0,
  };
  const rows = [];

  for (const item of snapshot.prizes) {
    if (!item || typeof item !== 'object') throw new Error('Invalid prize row');
    const num = item.number;
    const kind = item.kind;
    if (
      typeof num !== 'string' ||
      !FIVE_DIGITS.test(num) ||
      seen.has(num) ||
      typeof kind !== 'string' ||
      !(kind in PRIZE_PER_DECIMO_EUR)
    ) {
      throw new Error('Invalid prize entry');
    }
    seen.add(num);
    counts[kind] += 1;
    if (counts[kind] > EXPECTED_COUNTS[kind]) {
      throw new Error('Too many prizes for category');
    }
    rows.push({ number: num, kind });
  }

  const source =
    typeof snapshot.source === 'string' && snapshot.source
      ? snapshot.source
      : null;
  const updatedAt =
    typeof snapshot.updated_at === 'string' && snapshot.updated_at
      ? snapshot.updated_at
      : null;
  const verified =
    snapshot.verified === true && Boolean(source) && Boolean(updatedAt);
  const allCountsMatch =
    counts.first === EXPECTED_COUNTS.first &&
    counts.second === EXPECTED_COUNTS.second &&
    counts.third === EXPECTED_COUNTS.third &&
    counts.fourth === EXPECTED_COUNTS.fourth &&
    counts.fifth === EXPECTED_COUNTS.fifth &&
    counts.pedrea >= 1790 &&
    counts.pedrea <= EXPECTED_COUNTS.pedrea;
  const complete = verified && snapshot.complete === true && allCountsMatch;

  return { rows, verified, complete, source, updatedAt };
}

export function validateNumber(input, snapshot) {
  const num = typeof input?.number === 'string' ? input.number.trim() : '';
  if (!FIVE_DIGITS.test(num)) {
    throw new LotteryValidationError('Número: cinco cifras como texto');
  }
  const playedCents = parseEuroCents(input.played ?? '20');
  const paidCents =
    input.paid === undefined || input.paid === null || input.paid === ''
      ? playedCents
      : parseEuroCents(input.paid);
  if (paidCents < playedCents) {
    throw new LotteryValidationError(
      'El importe pagado no puede ser inferior al jugado',
    );
  }

  let parsed;
  try {
    parsed = validateSnapshotSchema(snapshot);
  } catch {
    return {
      number: num,
      status: 'source_unavailable',
      final: false,
      played: formatCents(playedCents),
      paid: formatCents(paidCents),
      donationOrFee: formatCents(paidCents - playedCents),
      prizes: [],
      gross: null,
      estimatedTax: null,
      net: null,
      source: null,
      updatedAt: null,
    };
  }

  if (!parsed.verified) {
    return {
      number: num,
      status: 'pending',
      final: false,
      played: formatCents(playedCents),
      paid: formatCents(paidCents),
      donationOrFee: formatCents(paidCents - playedCents),
      prizes: [],
      gross: null,
      estimatedTax: null,
      net: null,
      source: parsed.source,
      updatedAt: parsed.updatedAt,
    };
  }

  const hits = [];
  let totalGrossCents = 0;
  let totalTaxCents = 0;
  const x = Number.parseInt(num, 10);

  const addHit = (kind, perDecimoEur) => {
    const grossCents = proportionalCents(perDecimoEur, playedCents);
    const taxCents = proportionalTaxCents(perDecimoEur, playedCents);
    totalGrossCents += grossCents;
    totalTaxCents += taxCents;
    hits.push({
      kind,
      perDecimo: perDecimoEur,
      gross: formatCents(grossCents),
    });
  };

  for (const row of parsed.rows) {
    const v = Number.parseInt(row.number, 10);
    if (num === row.number) {
      addHit(row.kind, PRIZE_PER_DECIMO_EUR[row.kind]);
    }
    if (row.kind === 'first' || row.kind === 'second' || row.kind === 'third') {
      const prev = (v + 99_999) % 100_000;
      const next = (v + 1) % 100_000;
      if (x === prev || x === next) {
        addHit(`approx_${row.kind}`, APPROX_EUR[row.kind]);
      }
      if (num !== row.number && num.slice(-2) === row.number.slice(-2)) {
        addHit(`ending_${row.kind}`, 100);
      }
    }
    if (
      (row.kind === 'first' ||
        row.kind === 'second' ||
        row.kind === 'third' ||
        row.kind === 'fourth') &&
      num !== row.number &&
      num.slice(0, 3) === row.number.slice(0, 3)
    ) {
      addHit(`hundred_${row.kind}`, 100);
    }
    if (
      row.kind === 'first' &&
      num !== row.number &&
      num.slice(-1) === row.number.slice(-1)
    ) {
      addHit('refund', 20);
    }
  }

  const hasMoney = hits.length > 0 || parsed.complete;
  return {
    number: num,
    status:
      hits.length > 0
        ? 'prize_confirmed'
        : parsed.complete
          ? 'no_prize'
          : 'pending',
    final: parsed.complete,
    played: formatCents(playedCents),
    paid: formatCents(paidCents),
    donationOrFee: formatCents(paidCents - playedCents),
    prizes: hits,
    gross: hasMoney ? formatCents(totalGrossCents) : null,
    estimatedTax: hasMoney ? formatCents(totalTaxCents) : null,
    net: hasMoney ? formatCents(totalGrossCents - totalTaxCents) : null,
    source: parsed.source,
    updatedAt: parsed.updatedAt,
  };
}

export function validateBatch(entries, snapshot) {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 100) {
    throw new LotteryValidationError('Entre 1 y 100 participaciones');
  }
  const results = entries.map((entry) => validateNumber(entry, snapshot));
  let knownNetCents = 0;
  for (const r of results) {
    if (r.net !== null && r.net !== '0.00') {
      knownNetCents += parseEuroCents(r.net);
    }
  }
  return {
    results,
    knownNet: formatCents(knownNetCents),
    final: results.every((r) => r.final),
  };
}

let cachedSnapshot = null;
const CACHE_TTL_MS = 60_000;

export async function loadLotterySnapshot(
  url = DEFAULT_RESULTS_URL,
  fetchImpl = fetch,
) {
  if (!url || !url.startsWith('https://')) {
    return null;
  }
  const now = Date.now();
  if (cachedSnapshot && cachedSnapshot.url === url && cachedSnapshot.expiresAt > now) {
    return cachedSnapshot.data;
  }
  try {
    const res = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    cachedSnapshot = { url, data, expiresAt: now + CACHE_TTL_MS };
    return data;
  } catch {
    return cachedSnapshot?.url === url ? cachedSnapshot.data : null;
  }
}
