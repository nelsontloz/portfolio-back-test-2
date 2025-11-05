
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { HistoricalDataPoint, SimulationMetrics } from "./types"
import { differenceInDays, parseISO } from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsText(file);
  });
}

const normalizeDate = (dateInput: string | number): string => {
  // Check if it's a Unix timestamp (seconds or milliseconds)
  if (typeof dateInput === 'number' || (typeof dateInput === 'string' && /^\d+$/.test(dateInput))) {
    const numDate = Number(dateInput);
    // If it's likely seconds, convert to milliseconds
    const date = new Date(numDate * (String(numDate).length === 10 ? 1000 : 1));
    return date.toISOString().split('T')[0];
  }
  // Otherwise, assume it's a date string
  return new Date(dateInput).toISOString().split('T')[0];
};

export function parseCSV(content: string): HistoricalDataPoint[] {
  const lines = content.split('\n').filter(line => line.trim() !== '');
  if (lines.length < 2) throw new Error("CSV file must contain a header and at least one data row.");
  
  const header = lines[0].split(',').map(h => h.trim().toLowerCase());
  const dateIndex = header.findIndex(h => h.includes('date') || h.includes('time'));
  let priceIndex = header.findIndex(h => h === 'close');
  if (priceIndex === -1) {
    priceIndex = header.findIndex(h => h === 'price');
  }


  if (dateIndex === -1 || priceIndex === -1) {
    throw new Error('CSV must contain a date-like column (date, time) and a price-like column (close, price).');
  }

  return lines.slice(1).map(line => {
    const values = line.split(',');
    const date = normalizeDate(values[dateIndex]);
    const price = parseFloat(values[priceIndex]);
    return { date, price };
  }).filter(dp => dp.date && !isNaN(dp.price)).sort((a,b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

export function parseJSON(content: string): HistoricalDataPoint[] {
  const data = JSON.parse(content);
  if (!Array.isArray(data)) {
    throw new Error('JSON must be an array of objects.');
  }
  return data.map((item: any) => {
    const dateKey = Object.keys(item).find(k => k.toLowerCase().includes('date') || k.toLowerCase().includes('time'));
    let priceKey = Object.keys(item).find(k => k.toLowerCase() === 'close');
    if (!priceKey) {
        priceKey = Object.keys(item).find(k => k.toLowerCase() === 'price');
    }
    
    if (!dateKey || !priceKey) {
      // Look for a key that could be a price, like max or open if close/price not present
      const fallbackPriceKey = Object.keys(item).find(k => ['max', 'open', 'high', 'low'].includes(k.toLowerCase()));
      if(!dateKey || !fallbackPriceKey) {
        throw new Error('Each JSON object must have a date-like key and a price-like key (e.g., close, price, open, max).');
      }
      const date = normalizeDate(item[dateKey]);
      const price = parseFloat(item[fallbackPriceKey]);
      return { date, price };
    }

    const date = normalizeDate(item[dateKey]);
    const price = parseFloat(item[priceKey]);
    return { date, price };
  }).filter(dp => dp.date && !isNaN(dp.price)).sort((a,b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

// --- METRICS CALCULATION ---
export function calculateMetrics(
  history: { date: string, value: number }[],
  totalInvested: number,
  riskFreeRate = 0.02
): Omit<SimulationMetrics, 'liquidationEvents' | 'totalInvested' | 'netProfit' | 'totalReturnPercentage' | 'recurringInvestments' | 'initialInvestment'> {
  if (history.length < 2) {
    const finalValue = history[0]?.value || 0;
    return {
      finalValue, cagr: 0, sharpeRatio: 0, sortinoRatio: 0, calmarRatio: 0, sterlingRatio: 0, maxDrawdown: 0
    };
  }

  const finalValue = history[history.length - 1].value;
  
  const years = differenceInDays(parseISO(history[history.length - 1].date), parseISO(history[0].date)) / 365.25;
  const initialValue = history[0].value > 0 ? history[0].value : 1;
  const cagr = years > 0 ? Math.pow(finalValue / initialValue, 1 / years) - 1 : 0;

  let peak = 0;
  let maxDrawdown = 0;
  const returns: number[] = [];
  const negReturns: number[] = [];

  for (let i = 1; i < history.length; i++) {
    const prevValue = history[i-1].value;
    peak = Math.max(peak, prevValue);
    const drawdown = peak > 0 ? (peak - history[i].value) / peak : 0;
    if (drawdown > maxDrawdown) maxDrawdown = drawdown;
    
    if (prevValue > 0) {
      const dailyReturn = (history[i].value / prevValue) - 1;
      returns.push(dailyReturn);
      if(dailyReturn < 0) negReturns.push(dailyReturn);
    }
  }

  const avgReturn = returns.reduce((a, b) => a + b, 0) / (returns.length || 1);
  const stdDev = Math.sqrt(returns.map(x => Math.pow(x - avgReturn, 2)).reduce((a, b) => a + b, 0) / (returns.length || 1));
  const annualizedStdDev = stdDev * Math.sqrt(252);
  
  const negStdDev = Math.sqrt(negReturns.map(x => Math.pow(x, 2)).reduce((a, b) => a + b, 0) / (negReturns.length || 1));
  const annualizedNegStdDev = negStdDev * Math.sqrt(252);

  const annualizedAvgReturn = Math.pow(1 + avgReturn, 252) -1;

  const sharpeRatio = annualizedStdDev > 0 ? (annualizedAvgReturn - riskFreeRate) / annualizedStdDev : 0;
  const sortinoRatio = annualizedNegStdDev > 0 ? (annualizedAvgReturn - riskFreeRate) / annualizedNegStdDev : 0;
  
  const calmarRatio = maxDrawdown > 0 ? cagr / maxDrawdown : 0;
  const sterlingRatio = maxDrawdown > 0 ? cagr / maxDrawdown : 0; // Simplified Sterling Ratio

  return {
    finalValue, cagr, sharpeRatio, sortinoRatio, calmarRatio, sterlingRatio, maxDrawdown
  };
}


export function* generateAllocations(numAssets: number, step: number): Generator<number[]> {
  if (numAssets === 1) {
    yield [100];
    return;
  }
  
  const points = [];
  for(let i = 0; i<= 100; i+= step) points.push(i);
  if(points[points.length-1] !== 100) points.push(100);

  function* recursiveGenerator(k: number, currentSum: number): Generator<number[]> {
    if (k === 1) {
        if (points.includes(100 - currentSum)) {
            yield [100 - currentSum];
        }
        return;
    }
    for (const p of points) {
        if (currentSum + p <= 100) {
            for (const rest of recursiveGenerator(k - 1, currentSum + p)) {
                yield [p, ...rest];
            }
        }
    }
  }
  yield* recursiveGenerator(numAssets, 0);
}
