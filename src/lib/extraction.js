import { MARKETS } from './constants.js';

const EXTRACTION_PROMPT = `You are a trading screenshot parser specialized in MetaTrader 4 and MetaTrader 5 (MT4/MT5), with fallback support for other platforms (TradingView, Binance, IBKR, etc.).

Common MT4/MT5 screenshot types you'll see:
- Order ticket dialog (with Symbol, Volume, Stop Loss, Take Profit, Type: Buy/Sell)
- Trade tab in Terminal panel (open positions with live PnL)
- Account History tab (closed trades with Open Time, Close Time, Open Price, Close Price, S/L, T/P, Commission, Swap, Profit)
- One Click Trading panel
- Right-click "Save as Detailed Report" HTML export

MT4/MT5 specific rules:
- "Volume" in MT4/MT5 means LOTS, not units. 1 standard lot = 100,000 units for forex, 100 for stocks/indices CFDs, varies for crypto.
- For positionSize: return the UNIT count (lots × contract size). For forex: lots × 100000.
- Always include the original lots value in the "notes" field, e.g. "MT5: 0.10 lots"
- Symbol normalization: "EURUSD" → "EUR/USD", "XAUUSD" → "XAU/USD".
- "Buy" = Long, "Sell" = Short.
- "Profit" column in Account History = realized PnL.

Return ONLY a JSON object with this exact shape (no markdown):
{"asset": "...", "market": "Crypto"|"Stocks"|"Forex"|"Futures"|"Options", "direction": "Long"|"Short", "entryPrice": number, "exitPrice": number, "positionSize": number, "stopLoss": number|null, "takeProfit": number|null, "fees": number|null, "entryTime": "ISO|null", "exitTime": "ISO|null", "pnl": number|null, "confidence": "high"|"medium"|"low", "notes": "...", "warnings": []}`;

const ENDPOINT = import.meta.env.VITE_EXTRACTION_ENDPOINT || '';

export const extractionEnabled = !!ENDPOINT;

export async function extractTradeFromImage(base64Data, mediaType) {
  if (!ENDPOINT) {
    throw new Error('AI extraction not configured. Set VITE_EXTRACTION_ENDPOINT in .env to enable.');
  }
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ base64Data, mediaType, prompt: EXTRACTION_PROMPT })
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Extraction failed (${response.status}): ${errText.slice(0, 200)}`);
  }
  const data = await response.json();
  // Server is expected to return parsed JSON or the model's text
  if (data.parsed) return data.parsed;
  const text = (data.text || '').replace(/```json|```/g, '').trim();
  try {
    return JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error("Couldn't parse extraction result");
  }
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      const base64 = result.split(',')[1];
      resolve({ base64, mediaType: file.type, dataUrl: result });
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function compressImage(dataUrl, maxWidth = 900, quality = 0.75) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxWidth / img.width);
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      try { resolve(canvas.toDataURL('image/jpeg', quality)); }
      catch { resolve(dataUrl); }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}