
'use client';
import { useState, useMemo, useEffect, useRef } from 'react';
import { usePortfolioStore, usePortfolioActions } from '@/context/portfolio-context';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ArrowDown, ArrowUp, ArrowUpDown, SlidersHorizontal, Info, PlusCircle, Percent, XCircle } from 'lucide-react';
import { runOptimizer, runSimulation, generateAllocations } from '@/lib/simulation';
import type { OptimizationParameters, OptimizedPortfolioResult } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { DateSelector } from './date-selector';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { PortfolioConfig } from './backtester/portfolio-config';


export default function OptimizerTab() {
    const { assets, portfolios, globalSettings } = usePortfolioStore(s => s);
    const { addPortfolio, setGlobalStartDate } = usePortfolioActions();
    const { toast } = useToast();
    
    const [params, setParams] = useState<OptimizationParameters>({
        baselinePortfolioId: portfolios[0]?.id || '',
        allocationStep: 10,
        leverage: { min: 1, max: 1, step: 1 },
    });
    const [results, setResults] = useState<OptimizedPortfolioResult[] | null>(null);
    const [isOptimizing, setIsOptimizing] = useState(false);
    const [progress, setProgress] = useState(0);
    const [sortConfig, setSortConfig] = useState<{ key: keyof OptimizedPortfolioResult['metrics']; direction: 'asc' | 'desc' }>({ key: 'sharpeRatio', direction: 'desc' });
    const [filters, setFilters] = useState({ minCagr: '', maxDrawdown: ''});

    const [isBaselineEnabled, setIsBaselineEnabled] = useState(true);
    const [isLeverageEnabled, setIsLeverageEnabled] = useState(false);
    
    const optimizationWorkerRef = useRef<Generator<OptimizedPortfolioResult> | null>(null);
    const isCancelledRef = useRef(false);

    const baselinePortfolio = useMemo(() => {
        return portfolios.find(p => p.id === params.baselinePortfolioId);
    }, [portfolios, params.baselinePortfolioId]);
    
    useEffect(() => {
        if (portfolios.length > 0 && !portfolios.some(p => p.id === params.baselinePortfolioId)) {
            setParams(p => ({ ...p, baselinePortfolioId: portfolios[0].id }));
        }
    }, [portfolios, params.baselinePortfolioId]);

    const combinationCount = useMemo(() => {
        if (assets.length === 0 || (isBaselineEnabled && !baselinePortfolio)) return 0;
        
        const numAssets = isBaselineEnabled && baselinePortfolio 
            ? baselinePortfolio.allocations.filter(a => assets.some(asset => asset.id === a.assetId)).length
            : assets.length;

        if(numAssets === 0) return 0;

        const allocationCombinations = Array.from(generateAllocations(numAssets, params.allocationStep));
        
        let leverageSteps = 0;
        if (isLeverageEnabled && params.leverage.step > 0 && params.leverage.max >= params.leverage.min) {
            leverageSteps = Math.floor((params.leverage.max - params.leverage.min) / params.leverage.step) + 1;
        } else {
            leverageSteps = 1;
        }

        return allocationCombinations.length * leverageSteps;

    }, [params, baselinePortfolio, isBaselineEnabled, isLeverageEnabled, assets]);
    
    const processBatch = (totalCombinations: number, currentResults: OptimizedPortfolioResult[]) => {
      if (!optimizationWorkerRef.current || isCancelledRef.current) {
        setIsOptimizing(false);
        return;
      }

      const batchSize = 100;
      let batchCount = 0;
      
      while(batchCount < batchSize) {
        const { value, done } = optimizationWorkerRef.current.next();
        if(done) {
          const finalResults = [...currentResults];
          if (baselinePortfolio) {
              const [baselineSim] = runSimulation({ assets, portfolios: [baselinePortfolio], globalSettings });
              finalResults.unshift({
                  isBaseline: true,
                  allocations: baselinePortfolio.allocations,
                  leverage: baselinePortfolio.settings.investment.leverage,
                  metrics: baselineSim.metrics
              });
          }
          setResults(finalResults);
          setIsOptimizing(false);
          setProgress(100);
          return;
        }
        currentResults.push(value);
        batchCount++;
      }
      
      const newProgress = (currentResults.length / totalCombinations) * 100;
      setProgress(newProgress);

      setTimeout(() => processBatch(totalCombinations, currentResults), 0);
    };

    const handleStartOptimization = () => {
        if (isBaselineEnabled && !params.baselinePortfolioId) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please select a baseline portfolio or disable it.' });
            return;
        }
        if (!globalSettings.startDate) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please set a global start date.' });
            return;
        }
        
        setIsOptimizing(true);
        setProgress(0);
        setResults(null);
        isCancelledRef.current = false;
        
        try {
            const effectiveParams = { ...params };
            if (!isLeverageEnabled) {
                effectiveParams.leverage = { min: 1, max: 1, step: 1 };
            }
            if(!isBaselineEnabled) {
                effectiveParams.baselinePortfolioId = '';
            }
            
            const optimizerArgs = { assets, portfolios, globalSettings };
            const total = combinationCount;
            
            optimizationWorkerRef.current = runOptimizer(optimizerArgs, effectiveParams);
            processBatch(total, []);

        } catch(e) {
            toast({ variant: 'destructive', title: 'Optimization Failed', description: (e as Error).message });
            setIsOptimizing(false);
        }
    };
    
    const handleCancelOptimization = () => {
      isCancelledRef.current = true;
      optimizationWorkerRef.current = null;
      setIsOptimizing(false);
      setProgress(0);
      toast({ title: 'Optimization Cancelled' });
    }

    const filteredAndSortedResults = useMemo(() => {
        if (!results) return [];
        
        const minCagr = parseFloat(filters.minCagr) / 100;
        const maxDrawdown = parseFloat(filters.maxDrawdown) / 100;

        return results.filter(r => {
            let pass = true;
            if (!isNaN(minCagr) && r.metrics.cagr < minCagr) pass = false;
            if (!isNaN(maxDrawdown) && r.metrics.maxDrawdown > maxDrawdown) pass = false;
            return pass;
        }).sort((a, b) => {
            if (a.isBaseline) return -1;
            if (b.isBaseline) return 1;
            const aValue = a.metrics[sortConfig.key];
            const bValue = b.metrics[sortConfig.key];
            if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
            if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
            return 0;
        });

    }, [results, filters, sortConfig]);

    const handleSort = (key: keyof OptimizedPortfolioResult['metrics']) => {
        setSortConfig(current => ({
            key,
            direction: current.key === key && current.direction === 'desc' ? 'asc' : 'desc'
        }));
    };

    const renderSortArrow = (key: keyof OptimizedPortfolioResult['metrics']) => {
        if (sortConfig.key !== key) {
            return <ArrowUpDown className="inline-block h-4 w-4 ml-1 text-muted-foreground/50" />;
        }
        return sortConfig.direction === 'desc' 
            ? <ArrowDown className="inline-block h-4 w-4 ml-1 text-foreground" /> 
            : <ArrowUp className="inline-block h-4 w-4 ml-1 text-foreground" />;
    };

    const handleAddOptimizedPortfolio = (result: OptimizedPortfolioResult) => {
        const baseline = portfolios.find(p => p.id === params.baselinePortfolioId) || portfolios[0];
        if(!baseline) return;

        addPortfolio({
            name: `Opt - ${assets.find(a => a.id === result.allocations[0].assetId)?.name?.substring(0,4)} ${result.allocations[0].percentage.toFixed(0)}%`.substring(0, 25),
            allocations: result.allocations,
            settings: {
                ...baseline.settings,
                investment: {
                    ...baseline.settings.investment,
                    leverage: result.leverage,
                }
            }
        });
        toast({ title: 'Portfolio Added', description: `A new portfolio has been added to the backtester tab.` });
    };

    const minDate = assets.length > 0 ? new Date(Math.max(...assets.map(a => new Date(a.data[0]?.date).getTime()))) : undefined;

    if (portfolios.length === 0 || assets.length === 0) {
        return (
            <Alert>
                <Info className="h-4 w-4" />
                <AlertTitle>Setup Required</AlertTitle>
                <AlertDescription>
                    Please add at least one asset and one portfolio in the Backtester tab to use the Optimizer.
                </AlertDescription>
            </Alert>
        )
    }

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle>Portfolio Optimizer</CardTitle>
                    <CardDescription>Discover superior strategies by testing thousands of variations.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                     <div className="grid md:grid-cols-2 gap-6 items-start">
                        <div className='space-y-6'>
                            <fieldset className="grid gap-4 p-4 border rounded-lg">
                               <legend className="text-sm font-medium px-1 -ml-1">Parameters</legend>
                               <div className="space-y-2">
                                    <div className="flex items-center space-x-2">
                                      <Switch id="baseline-enabled" checked={isBaselineEnabled} onCheckedChange={setIsBaselineEnabled} disabled={isOptimizing}/>
                                      <Label htmlFor="baseline-enabled">Use a Baseline Portfolio</Label>
                                    </div>
                                    <Select value={params.baselinePortfolioId} onValueChange={val => setParams(p => ({ ...p, baselinePortfolioId: val }))} disabled={!isBaselineEnabled || portfolios.length === 0 || isOptimizing}>
                                        <SelectTrigger><SelectValue placeholder="Select a portfolio" /></SelectTrigger>
                                        <SelectContent>
                                            {portfolios.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label>Allocation Step (%)</Label>
                                    <Input type="number" value={params.allocationStep} onChange={e => setParams(p => ({ ...p, allocationStep: parseFloat(e.target.value) || 10 }))} min="1" max="50" disabled={isOptimizing}/>
                                </div>
                                <div className="space-y-2">
                                    <div className="flex items-center space-x-2">
                                        <Switch id="leverage-enabled" checked={isLeverageEnabled} onCheckedChange={setIsLeverageEnabled} disabled={isOptimizing} />
                                        <Label htmlFor="leverage-enabled">Vary Leverage</Label>
                                    </div>
                                    <div className="grid grid-cols-3 gap-2">
                                        <div>
                                            <Label htmlFor="leverage-min" className="text-xs text-muted-foreground">Min</Label>
                                            <Input id="leverage-min" type="number" placeholder="Min" value={params.leverage.min} onChange={e => setParams(p => ({ ...p, leverage: { ...p.leverage, min: parseFloat(e.target.value) || 1 }}))} disabled={!isLeverageEnabled || isOptimizing} />
                                        </div>
                                        <div>
                                            <Label htmlFor="leverage-max" className="text-xs text-muted-foreground">Max</Label>
                                            <Input id="leverage-max" type="number" placeholder="Max" value={params.leverage.max} onChange={e => setParams(p => ({ ...p, leverage: { ...p.leverage, max: parseFloat(e.target.value) || 1 }}))} disabled={!isLeverageEnabled || isOptimizing} />
                                        </div>
                                        <div>
                                            <Label htmlFor="leverage-step" className="text-xs text-muted-foreground">Step</Label>
                                            <Input id="leverage-step" type="number" placeholder="Step" value={params.leverage.step} onChange={e => setParams(p => ({ ...p, leverage: { ...p.leverage, step: parseFloat(e.target.value) || 0.1 }}))} disabled={!isLeverageEnabled || isOptimizing} />
                                        </div>
                                    </div>
                                </div>
                            </fieldset>
                             <fieldset className="grid gap-4 p-4 border rounded-lg">
                                <legend className="text-sm font-medium px-1 -ml-1">Date Range</legend>
                                <DateSelector
                                    label="Optimization Start Date"
                                    description="This date range will be used for calculating optimizer metrics."
                                    date={globalSettings.startDate}
                                    setDate={setGlobalStartDate}
                                    disabled={assets.length === 0 || isOptimizing}
                                    minDate={minDate}
                                />
                            </fieldset>
                        </div>
                        {baselinePortfolio && isBaselineEnabled && (
                            <div className="row-span-2">
                                <PortfolioConfig portfolio={baselinePortfolio} />
                            </div>
                        )}
                    </div>
                    <div className="flex items-center gap-4 pt-4">
                        {!isOptimizing ? (
                          <Button onClick={handleStartOptimization} disabled={isOptimizing || (isBaselineEnabled && !baselinePortfolio)}>
                              <SlidersHorizontal /> Start Optimization
                          </Button>
                        ) : (
                          <Button onClick={handleCancelOptimization} variant="destructive">
                              <XCircle /> Cancel Optimization
                          </Button>
                        )}
                        <p className="text-sm text-muted-foreground">
                            {!isOptimizing && combinationCount > 0 && `~${combinationCount.toLocaleString()} combinations will be tested.`}
                        </p>
                    </div>
                </CardContent>
            </Card>

            {(isOptimizing || results) && (
                <Card>
                    <CardHeader>
                        <CardTitle>Optimization Results</CardTitle>
                        <CardDescription>Top 100 results from the optimization run. Click headers to sort.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {isOptimizing && (
                            <div className="flex items-center gap-4">
                                <Progress value={progress} className="w-full" />
                                <span className="text-sm font-medium text-muted-foreground">{Math.round(progress)}%</span>
                            </div>
                        )}
                        {results && (
                           <>
                            <div className="grid grid-cols-2 gap-4">
                               <div className="flex items-center gap-2">
                                  <Label htmlFor='min-cagr'>Min CAGR</Label>
                                  <Input id="min-cagr" type="number" placeholder="e.g. 15" value={filters.minCagr} onChange={e => setFilters(f => ({...f, minCagr: e.target.value}))} className="h-8" />
                                  <Percent className="h-4 w-4 text-muted-foreground" />
                               </div>
                                <div className="flex items-center gap-2">
                                  <Label htmlFor='max-drawdown'>Max Drawdown</Label>
                                  <Input id="max-drawdown" type="number" placeholder="e.g. 20" value={filters.maxDrawdown} onChange={e => setFilters(f => ({...f, maxDrawdown: e.target.value}))} className="h-8" />
                                  <Percent className="h-4 w-4 text-muted-foreground" />
                               </div>
                            </div>
                           <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Allocations</TableHead>
                                        <TableHead>Leverage</TableHead>
                                        <TableHead onClick={() => handleSort('cagr')} className="cursor-pointer hover:bg-muted/50 rounded-md p-2">CAGR {renderSortArrow('cagr')}</TableHead>
                                        <TableHead onClick={() => handleSort('maxDrawdown')} className="cursor-pointer hover:bg-muted/50 rounded-md p-2">Max Drawdown {renderSortArrow('maxDrawdown')}</TableHead>
                                        <TableHead onClick={() => handleSort('sharpeRatio')} className="cursor-pointer hover:bg-muted/50 rounded-md p-2">Sharpe {renderSortArrow('sharpeRatio')}</TableHead>
                                        <TableHead onClick={() => handleSort('sortinoRatio')} className="cursor-pointer hover:bg-muted/50 rounded-md p-2">Sortino {renderSortArrow('sortinoRatio')}</TableHead>
                                        <TableHead></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredAndSortedResults.slice(0, 100).map((r, i) => (
                                        <TableRow key={i} className={cn(r.isBaseline && 'bg-primary/10 hover:bg-primary/20')}>
                                            <TableCell className="text-xs max-w-xs truncate">
                                                {r.isBaseline && <strong className="text-primary pr-2">[BASELINE]</strong>}
                                                {r.allocations.map(a => `${assets.find(as => as.id === a.assetId)?.name}: ${a.percentage.toFixed(0)}%`).join(' / ')}
                                            </TableCell>
                                            <TableCell>{r.leverage.toFixed(2)}x</TableCell>
                                            <TableCell>{(r.metrics.cagr * 100).toFixed(2)}%</TableCell>
                                            <TableCell className="text-destructive">{(r.metrics.maxDrawdown * 100).toFixed(2)}%</TableCell>
                                            <TableCell>{r.metrics.sharpeRatio.toFixed(2)}</TableCell>
                                            <TableCell>{r.metrics.sortinoRatio.toFixed(2)}</TableCell>
                                            <TableCell>
                                                {!r.isBaseline && 
                                                    <Button size="sm" variant="outline" onClick={() => handleAddOptimizedPortfolio(r)}>
                                                        <PlusCircle /> Add
                                                    </Button>
                                                }
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                           </div>
                           </>
                        )}
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
