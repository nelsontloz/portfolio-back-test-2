
'use client';
import type { Portfolio } from '@/lib/types';
import { usePortfolioStore, usePortfolioActions, PORTFOLIO_COLORS } from '@/context/portfolio-context';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Separator } from '@/components/ui/separator';
import { Circle, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { produce } from 'immer';

type PortfolioConfigProps = {
  portfolio: Portfolio;
};

export function PortfolioConfig({ portfolio }: PortfolioConfigProps) {
  const { assets } = usePortfolioStore(s => ({ assets: s.assets }));
  const { updatePortfolio, removePortfolio } = usePortfolioActions();

  const handleUpdate = <T extends keyof Portfolio>(key: T, value: Portfolio[T]) => {
    updatePortfolio({ ...portfolio, [key]: value });
  };

  const handleSettingsChange = <K1 extends keyof Portfolio['settings'], K2 extends keyof Portfolio['settings'][K1]>(
    key1: K1,
    key2: K2,
    value: Portfolio['settings'][K1][K2]
  ) => {
    const newPortfolio = produce(portfolio, draft => {
      (draft.settings[key1] as any)[key2] = value;
    });
    updatePortfolio(newPortfolio);
  };
  
  const handleAllocationChange = (assetId: string, percentage: number) => {
    const newPortfolio = produce(portfolio, draft => {
        let alloc = draft.allocations.find(a => a.assetId === assetId);
        if (alloc) {
            if (percentage > 0) {
                alloc.percentage = percentage;
            } else {
                draft.allocations = draft.allocations.filter(a => a.assetId !== assetId);
            }
        } else if (percentage > 0) {
            draft.allocations.push({ assetId, percentage });
        }
    });
    updatePortfolio(newPortfolio);
  };

  const distributeEqually = () => {
    if (assets.length === 0) return;
    const newAllocations = assets.map(asset => ({ assetId: asset.id, percentage: 100 / assets.length }));
    handleUpdate('allocations', newAllocations);
  };

  const normalizeTo100 = () => {
    const total = portfolio.allocations.reduce((sum, alloc) => sum + alloc.percentage, 0);
    if(total === 0) return;
    const newAllocations = portfolio.allocations.map(alloc => ({ ...alloc, percentage: (alloc.percentage / total) * 100 }));
    handleUpdate('allocations', newAllocations);
  };
  
  const totalAllocation = portfolio.allocations.reduce((sum, alloc) => sum + alloc.percentage, 0);
  
  const portfolioAssets = assets.filter(asset => 
      portfolio.allocations.some(alloc => alloc.assetId === asset.id)
  );

  const unallocatedAssets = assets.filter(asset => 
      !portfolio.allocations.some(alloc => alloc.assetId === asset.id)
  );


  return (
    <Card className="w-full max-w-[380px] shrink-0">
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
            <Input 
                value={portfolio.name} 
                onChange={(e) => handleUpdate('name', e.target.value)}
                className="text-lg font-bold border-0 shadow-none -ml-3"
            />
            <Select value={portfolio.color} onValueChange={(value) => handleUpdate('color', value)}>
                <SelectTrigger className="w-12 h-8 p-2 border-0">
                    <SelectValue asChild>
                        <Circle className="w-5 h-5" style={{ fill: portfolio.color, color: portfolio.color }} />
                    </SelectValue>
                </SelectTrigger>
                <SelectContent>
                    <div className="grid grid-cols-4 gap-2 p-2">
                        {PORTFOLIO_COLORS.map(color => (
                            <SelectItem key={color} value={color} className="p-0 flex justify-center items-center h-8 w-8 rounded-md">
                                <Circle className="w-5 h-5" style={{ fill: color, color: color }} />
                            </SelectItem>
                        ))}
                    </div>
                </SelectContent>
            </Select>
        </div>
        <CardDescription>Configure this portfolio's strategy and asset allocation.</CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="allocation">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="allocation">Allocation</TabsTrigger>
            <TabsTrigger value="investment">Investment</TabsTrigger>
            <TabsTrigger value="rebalancing">Rebalancing</TabsTrigger>
          </TabsList>
          <TabsContent value="allocation" className="mt-4 space-y-4">
            <div className="space-y-2">
                {portfolioAssets.map(asset => (
                    <div key={asset.id} className="grid grid-cols-3 items-center gap-2">
                        <Label htmlFor={`${portfolio.id}-${asset.id}`} className="truncate col-span-1">{asset.name}</Label>
                        <Input
                            id={`${portfolio.id}-${asset.id}`}
                            type="number"
                            value={portfolio.allocations.find(a => a.assetId === asset.id)?.percentage.toFixed(2) || '0.00'}
                            onChange={e => handleAllocationChange(asset.id, parseFloat(e.target.value) || 0)}
                            className="text-right col-span-2"
                            min="0"
                            max="100"
                            step="0.01"
                        />
                    </div>
                ))}
                {unallocatedAssets.length > 0 && (
                     <Select onValueChange={(assetId) => handleAllocationChange(assetId, 0)}>
                        <SelectTrigger className='w-full'>
                            <SelectValue placeholder="Add an asset..." />
                        </SelectTrigger>
                        <SelectContent>
                            {unallocatedAssets.map(asset => (
                                <SelectItem key={asset.id} value={asset.id}>{asset.name}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
            </div>
            <Separator />
            <div className="flex justify-between items-center font-medium">
                <span>Total:</span>
                <span className={cn(
                    'font-semibold',
                    Math.abs(totalAllocation - 100) < 0.01 ? 'text-green-600' : totalAllocation > 100 ? 'text-destructive' : 'text-amber-600'
                )}>
                    {totalAllocation.toFixed(2)}%
                </span>
            </div>
            <div className="flex gap-2">
                <Button variant="outline" size="sm" className="w-full" onClick={distributeEqually} disabled={assets.length === 0}>Distribute Equally</Button>
                <Button variant="outline" size="sm" className="w-full" onClick={normalizeTo100} disabled={totalAllocation === 0}>Normalize to 100%</Button>
            </div>
          </TabsContent>
          <TabsContent value="investment" className="mt-4 space-y-4">
              <div className="space-y-2">
                <Label>Initial Investment</Label>
                <Input type="number" value={portfolio.settings.investment.initialInvestment} onChange={e => handleSettingsChange('investment', 'initialInvestment', parseFloat(e.target.value))} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-2">
                    <Label>Recurring Investment</Label>
                    <Input type="number" value={portfolio.settings.investment.recurringInvestment} onChange={e => handleSettingsChange('investment', 'recurringInvestment', parseFloat(e.target.value))} />
                </div>
                <div className="space-y-2">
                    <Label>Frequency</Label>
                    <Select value={portfolio.settings.investment.recurringFrequency} onValueChange={value => handleSettingsChange('investment', 'recurringFrequency', value as any)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="none">None</SelectItem>
                            <SelectItem value="daily">Daily</SelectItem>
                            <SelectItem value="weekly">Weekly</SelectItem>
                            <SelectItem value="monthly">Monthly</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Leverage</Label>
                <Input type="number" value={portfolio.settings.investment.leverage} onChange={e => handleSettingsChange('investment', 'leverage', parseFloat(e.target.value))} min="1" step="0.1" />
              </div>
          </TabsContent>
          <TabsContent value="rebalancing" className="mt-4 space-y-4">
              <RadioGroup value={portfolio.settings.rebalancing.type} onValueChange={value => handleSettingsChange('rebalancing', 'type', value as any)}>
                  <div className="flex items-center space-x-2"><RadioGroupItem value="none" id={`${portfolio.id}-r-none`} /><Label htmlFor={`${portfolio.id}-r-none`}>None</Label></div>
                  <div className="flex items-center space-x-2"><RadioGroupItem value="time" id={`${portfolio.id}-r-time`} /><Label htmlFor={`${portfolio.id}-r-time`}>Time-based</Label></div>
                  <div className="flex items-center space-x-2"><RadioGroupItem value="threshold" id={`${portfolio.id}-r-threshold`} /><Label htmlFor={`${portfolio.id}-r-threshold`}>Threshold-based</Label></div>
              </RadioGroup>
              {portfolio.settings.rebalancing.type === 'time' && (
                  <div className="space-y-2 pl-6">
                      <Label>Rebalance Period</Label>
                      <Select value={portfolio.settings.rebalancing.period} onValueChange={value => handleSettingsChange('rebalancing', 'period', value as any)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                              <SelectItem value="monthly">Monthly</SelectItem>
                              <SelectItem value="quarterly">Quarterly</SelectItem>
                              <SelectItem value="semiannually">Semi-Annually</SelectItem>
                              <SelectItem value="annually">Annually</SelectItem>
                          </SelectContent>
                      </Select>
                  </div>
              )}
               {portfolio.settings.rebalancing.type === 'threshold' && (
                  <div className="space-y-2 pl-6">
                      <Label>Drift Threshold (%)</Label>
                      <Input type="number" value={portfolio.settings.rebalancing.threshold} onChange={e => handleSettingsChange('rebalancing', 'threshold', parseFloat(e.target.value))} min="1" max="100" />
                  </div>
              )}
          </TabsContent>
        </Tabs>
      </CardContent>
      <CardFooter>
        <Button variant="destructive" className="w-full" onClick={() => removePortfolio(portfolio.id)}>
          <Trash2 /> Remove Portfolio
        </Button>
      </CardFooter>
    </Card>
  );
}
