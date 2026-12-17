// Notional value of a position. positionSize stored in units (lots × contract size),
// so notional = size × entry price for forex, gold, stocks alike.
export function calcNotional(t) {
  const entry = +t.entryPrice || 0;
  const size = +t.positionSize || 0;
  return entry * size;
}

export function calcMargin(t, leverage) {
  const lev = +leverage || 1;
  return calcNotional(t) / lev;
}

export function calcTrade(t) {
  const entry = +t.entryPrice || 0;
  const exit = +t.exitPrice || 0;
  const size = +t.positionSize || 0;
  const fees = +t.fees || 0;
  const risked = +t.capitalRisked || 0;
  const stop = +t.stopLoss || 0;

  const direction = t.direction === 'Long' ? 1 : -1;
  const grossPnl = (exit - entry) * size * direction;
  const pnl = grossPnl - fees;
  const cost = entry * size;
  const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0;

  let rMultiple = 0;
  if (stop > 0 && entry > 0) {
    const riskPerUnit = Math.abs(entry - stop);
    if (riskPerUnit > 0) {
      const rewardPerUnit = (exit - entry) * direction;
      rMultiple = rewardPerUnit / riskPerUnit;
    }
  } else if (risked > 0) {
    rMultiple = pnl / risked;
  }

  let duration = '—';
  if (t.entryTime && t.exitTime) {
    const ms = new Date(t.exitTime) - new Date(t.entryTime);
    if (ms > 0) {
      const m = Math.floor(ms / 60000);
      if (m < 60) duration = `${m}m`;
      else if (m < 1440) duration = `${Math.floor(m / 60)}h ${m % 60}m`;
      else duration = `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
    }
  }

  return {
    pnl: +pnl.toFixed(2),
    pnlPct: +pnlPct.toFixed(2),
    rMultiple: +rMultiple.toFixed(2),
    isWin: pnl > 0,
    duration
  };
}

export const fmt = (n, d = 2) => {
  if (n === null || n === undefined || isNaN(n)) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
};
export const fmtPct = (n) => `${n >= 0 ? '+' : ''}${fmt(n)}%`;
export const fmt$ = (n) => `${n < 0 ? '-' : ''}$${fmt(Math.abs(n))}`;
export const dateKey = (d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10);