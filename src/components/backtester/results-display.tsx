
'use client';
import type { SimulationResult } from '@/lib/types';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ArrowLeft, Maximize, Minimize } from 'lucide-react';
import { ResponsiveContainer, LineChart, CartesianGrid, XAxis, YAxis, Tooltip, Legend, Line, AreaChart, Area, Brush, ReferenceLine } from 'recharts';
import { format } from 'date-fns';
import { calculateMetrics } from '@/lib/utils';
import { Skeleton } from '../ui/skeleton';

type ResultsDisplayProps = {
  results: SimulationResult[];
  onBack: () => void;
};

const formatCurrency = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
const formatPercent = (value: number) => `${(value * 100).toFixed(2)}%`;

const CustomTooltip = (props: any) => {
    if (props.active && props.payload && props.payload.length) {
        const { payload, label } = props;
        return (
            <Card className="text-sm shadow-lg">
                <CardHeader className="p-2 border-b">
                    <CardTitle className="text-base">{format(new Date(label), 'PPP')}</CardTitle>
                </CardHeader>
                <CardContent className="p-2">
                {payload.map((p: any, i: number) => (
                    <div key={i} className="flex justify-between items-center gap-4">
                        <div className="flex items-center gap-2">
                            <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.stroke || p.fill }}></div>
                            <span className="text-muted-foreground">{p.name}:</span>
                        </div>
                        <span className="font-semibold text-foreground">
                            {p.dataKey.toLowerCase().includes('drawdown') ? formatPercent(p.value) : formatCurrency(p.value)}
                        </span>
                    </div>
                ))}
                </CardContent>
            </Card>
        );
    }
    return null;
};

type ScopedMetrics = Record<string, SimulationResult['metrics']>;

export function ResultsDisplay({ results, onBack }: ResultsDisplayProps) {
  const [logScale, setLogScale] = useState(false);
  const [selectedPortfolioId, setSelectedPortfolioId] = useState<string | null>(null);
  const [scopedMetrics, setScopedMetrics] = useState<ScopedMetrics | null>(null);
  const [brushRange, setBrushRange] = useState<{ startIndex?: number; endIndex?: number }>({});

  const handleBrushChange = (range: typeof brushRange) => {
    setBrushRange(range);
    if (range.startIndex !== undefined && range.endIndex !== undefined) {
      const newScopedMetrics: ScopedMetrics = {};
      for (const result of results) {
        const slicedHistory = result.history.slice(range.startIndex, range.endIndex + 1);
        if (slicedHistory.length > 1) {
           const initialInvestment = result.metrics.initialInvestment + 
            result.metrics.recurringInvestments.filter(inv => 
                new Date(inv.date) >= new Date(slicedHistory[0].date) && new Date(inv.date) <= new Date(slicedHistory[slicedHistory.length-1].date)
            ).reduce((sum, inv) => sum + inv.amount, 0);

          newScopedMetrics[result.portfolioId] = calculateMetrics(slicedHistory, initialInvestment) as SimulationResult['metrics'];
        }
      }
      setScopedMetrics(newScopedMetrics);
    } else {
      setScopedMetrics(null);
    }
  };

  const selectedResult = selectedPortfolioId ? results.find(r => r.portfolioId === selectedPortfolioId) : null;
  const data = selectedResult ? selectedResult.history : results[0]?.history;

  const valueChartData = data?.map(h => {
    const dataPoint: { date: string, [key: string]: any } = { date: h.date };
    if (selectedResult) {
      Object.entries(selectedResult.assetValueHistory).forEach(([assetName, history]) => {
          const point = history.find(p => p.date === h.date);
          if (point) dataPoint[assetName] = point.value;
      });
    } else {
        results.forEach(r => {
            const point = r.history.find(p => p.date === h.date);
            if (point) dataPoint[r.portfolioName] = point.value;
        });
    }
    return dataPoint;
  });

  const drawdownChartData = data?.map(h => {
    const dataPoint: { date: string, [key: string]: any } = { date: h.date };
    if (selectedResult) {
        const point = selectedResult.drawdownHistory.find(p => p.date === h.date);
        if (point) dataPoint[`${selectedResult.portfolioName} Drawdown`] = point.drawdown;
    } else {
        results.forEach(r => {
            const point = r.drawdownHistory.find(p => p.date === h.date);
            if (point) dataPoint[`${r.portfolioName} Drawdown`] = point.drawdown;
        });
    }
    return dataPoint;
  });

  const chartKeys = selectedResult 
    ? Object.keys(selectedResult.assetValueHistory)
    : results.map(r => r.portfolioName);

  const colors = selectedResult
    ? Object.keys(selectedResult.assetValueHistory).map((_, i) => `hsl(var(--chart-${(i % 5) + 2}))`)
    : results.map(r => r.portfolioColor);
    
  const metricsToDisplay = (result: SimulationResult) => (scopedMetrics ? scopedMetrics[result.portfolioId] : result.metrics) || result.metrics;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <Button variant="outline" onClick={onBack}><ArrowLeft /> Back to Config</Button>
        {selectedPortfolioId && (
            <Button variant="outline" onClick={() => setSelectedPortfolioId(null)}>Back to Comparison</Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <div className="flex justify-between items-start">
            <div>
              <CardTitle>{selectedResult ? `${selectedResult.portfolioName} - Asset Breakdown` : 'Portfolio Value'}</CardTitle>
              <CardDescription>Value of portfolios over time. Drag on the chart to zoom.</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => setLogScale(!logScale)}>
                {logScale ? <Minimize /> : <Maximize />}
                {logScale ? 'Linear Scale' : 'Log Scale'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pr-8">
            {!valueChartData ? <Skeleton className='w-full h-[450px]'/> :
                <ResponsiveContainer width="100%" height={450}>
                    <LineChart data={valueChartData} syncId="portfolioCharts">
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" tickFormatter={(tick) => format(new Date(tick), 'MMM yy')} minTickGap={30} />
                    <YAxis width={80} scale={logScale ? 'log' : 'linear'} domain={logScale ? ['auto', 'auto'] : [0, 'auto']} tickFormatter={tick => `$${tick.toLocaleString()}`} />
                    <Tooltip content={<CustomTooltip />} />
                    <Legend />
                    {chartKeys.map((key, i) => (
                        <Line key={key} name={key} type="monotone" dataKey={key} stroke={colors[i]} dot={false} strokeWidth={2} />
                    ))}
                     <Brush 
                        dataKey="date" 
                        height={30} 
                        stroke="hsl(var(--primary))"
                        startIndex={brushRange.startIndex}
                        endIndex={brushRange.endIndex}
                        onChange={handleBrushChange}
                        tickFormatter={(tick) => format(new Date(tick), 'MMM yy')}
                    />
                    </LineChart>
                </ResponsiveContainer>
            }
        </CardContent>
      </Card>
      
      <Card>
        <CardHeader>
          <CardTitle>Portfolio Drawdown</CardTitle>
          <CardDescription>Percentage loss from peak value over time.</CardDescription>
        </CardHeader>
        <CardContent className="pr-8">
         {!drawdownChartData ? <Skeleton className='w-full h-[300px]'/> :
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={drawdownChartData} syncId="portfolioCharts">
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" tickFormatter={(tick) => format(new Date(tick), 'MMM yy')} minTickGap={30} />
              <YAxis width={80} domain={[ 'auto', 0]} tickFormatter={tick => `${(tick * 100).toFixed(0)}%`} />
              <Tooltip content={<CustomTooltip />} />
              <Legend />
              <ReferenceLine y={0} stroke="hsl(var(--foreground))" strokeOpacity={0.5} />
              {(selectedResult ? [selectedResult] : results).map((r) => (
                 <Area key={r.portfolioId} name={`${r.portfolioName} Drawdown`} type="monotone" dataKey={`${r.portfolioName} Drawdown`} stroke={r.portfolioColor} fill={r.portfolioColor} fillOpacity={0.3} />
              ))}
            </AreaChart>
          </ResponsiveContainer>
         }
        </CardContent>
      </Card>
      
      <Card>
        <CardHeader>
          <CardTitle>Performance Summary</CardTitle>
          <CardDescription>Key metrics for each portfolio's performance {scopedMetrics ? "over the selected time period." : "over the entire duration."}</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Portfolio</TableHead>
                <TableHead>Final Value</TableHead>
                <TableHead>CAGR</TableHead>
                <TableHead>Max Drawdown</TableHead>
                <TableHead>Sharpe</TableHead>
                <TableHead>Sortino</TableHead>
                <TableHead>Calmar</TableHead>
                <TableHead>Sterling</TableHead>
                <TableHead>Liquidations</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {results.map(r => {
                const metrics = metricsToDisplay(r);
                return (
                    <TableRow key={r.portfolioId}>
                        <TableCell className="font-medium flex items-center gap-2">
                            <div className="w-3 h-3 rounded-full shrink-0" style={{backgroundColor: r.portfolioColor}}></div>
                            {r.portfolioName}
                        </TableCell>
                        <TableCell>{formatCurrency(metrics.finalValue)}</TableCell>
                        <TableCell>{formatPercent(metrics.cagr)}</TableCell>
                        <TableCell className="text-destructive">{formatPercent(metrics.maxDrawdown)}</TableCell>
                        <TableCell>{metrics.sharpeRatio.toFixed(2)}</TableCell>
                        <TableCell>{metrics.sortinoRatio.toFixed(2)}</TableCell>
                        <TableCell>{metrics.calmarRatio.toFixed(2)}</TableCell>
                        <TableCell>{metrics.sterlingRatio.toFixed(2)}</TableCell>
                        <TableCell>{metrics.liquidationEvents}</TableCell>
                        <TableCell>
                            {!selectedPortfolioId && (
                                <Button variant="ghost" size="sm" onClick={() => setSelectedPortfolioId(r.portfolioId)}>
                                Drill Down
                                </Button>
                            )}
                        </TableCell>
                    </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
