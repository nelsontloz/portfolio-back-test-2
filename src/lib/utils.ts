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

export function parseCSV(content: string): HistoricalDataPoint[] {
  const lines = content.split('\n').filter(line => line.trim() !== '');
  const header = lines[0].split(',').map(h => h.trim().toLowerCase());
  const dateIndex = header.findIndex(h => h.includes('date') || h.includes('time'));
  const priceIndex = header.findIndex(h => h.includes('price') || h.includes('close'));

  if (dateIndex === -1 || priceIndex === -1) {
    throw new Error('CSV must contain "date" and "price"/"close" columns.');
  }

  return lines.slice(1).map(line => {
    const values = line.split(',');
    const date = new Date(values[dateIndex]).toISOString().split('T')[0];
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
    const priceKey = Object.keys(item).find(k => k.toLowerCase().includes('price') || k.toLowerCase().includes('close'));

    if (!dateKey || !priceKey) {
      throw new Error('Each JSON object must have a date-like key and a price-like key.');
    }
    const date = new Date(item[dateKey]).toISOString().split('T')[0];
    const price = parseFloat(item[priceKey]);
    return { date, price };
  }).filter(dp => dp.date && !isNaN(dp.price)).sort((a,b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}
