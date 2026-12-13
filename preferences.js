// Shared by the Host config schema and the client-side settings editor.
export const defaults = Object.freeze({
  visible: true, mode: 'standard', today: true, month: true, tokens: true, cache: true,
  trend: true, balance: false, convert: true, rate: '0.08', symbol: '¥', interval: 10, cacheInterval: 60,
});

export function cleanSettings(input) {
  const result = { ...defaults };
  for (const [key, initial] of Object.entries(defaults)) {
    let value = input[key] ?? initial;
    if (typeof initial === 'boolean' && typeof value !== 'boolean') throw Error('invalidSettings');
    if (key === 'mode' && !['standard', 'compact', 'minimal'].includes(value)) throw Error('invalidSettings');
    if (typeof initial === 'number') {
      if (!/^\d+$/.test(String(value)) || value < 1 || value > 86400) throw Error('invalidSettings');
      value = Number(value);
    }
    if (key === 'rate') {
      value = String(value).trim();
      if (value.length > 64 || !/^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d{1,3})?$/i.test(value) ||
          Number(value) > 1e12 || (/[1-9]/.test(value.split(/e/i)[0]) && Number(value) < 1e-12)) throw Error('invalidSettings');
    }
    if (key === 'symbol') {
      if (typeof value !== 'string' || /\p{C}/u.test(value) || [...value.trim()].length > 8) throw Error('invalidSettings');
      value = value.trim();
    }
    result[key] = value;
  }
  return result;
}

// Decimal multiplication and ties-to-even, matching token-cost-monitor conversion.py.
export function convertedMoney(amount, { rate, symbol }) {
  if (!Number.isFinite(amount)) return '—';
  function decimal(text) {
    const [mantissa, exponent = '0'] = text.toLowerCase().split('e');
    const [whole, decimal = ''] = mantissa.split('.');
    return [BigInt(whole + decimal), decimal.length - Number(exponent)];
  }
  const [a, x] = decimal(String(Math.abs(amount)));
  const [b, y] = decimal(rate);
  const product = a * b;
  const scale = x + y;
  const digits = product && scale - String(product).length >= 2 ? 6 : 4;
  const divisor = 10n ** BigInt(Math.max(0, scale - digits));
  const scaled = product * 10n ** BigInt(Math.max(0, digits - scale));
  let units = scaled / divisor;
  const twice = 2n * (scaled % divisor);
  if (twice > divisor || (twice === divisor && units % 2n)) units++;
  const s = units.toString().padStart(digits + 1, '0');
  return `${symbol}${amount < 0 && product ? '-' : ''}${BigInt(s.slice(0,-digits)).toLocaleString('en-US')}.${s.slice(-digits)}`;
}
