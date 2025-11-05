
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { HistoricalDataPoint } from "./types"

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
  const priceIndex = header.findIndex(h => h === 'close' || h === 'price');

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
    const priceKey = Object.keys(item).find(k => k.toLowerCase() === 'close' || k.toLowerCase() === 'price');
    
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
