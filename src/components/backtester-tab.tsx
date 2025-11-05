
'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { usePortfolioStore, usePortfolioActions } from '@/context/portfolio-context';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { FileUp, Info, PlayCircle, PlusCircle } from 'lucide-react';
import { DataManager } from './backtester/data-manager';
import { PortfolioConfig } from './backtester/portfolio-config';
import { ResultsDisplay } from './backtester/results-display';
import type { SimulationResult } from '@/lib/types';
import { runSimulation } from '@/lib/simulation';
import { useToast } from '@/hooks/use-toast';

export default function BacktesterTab() {
  const { assets, portfolios, globalSettings } = usePortfolioStore(s => s);
  const { addPortfolio } = usePortfolioActions();
  const [results, setResults] = useState<SimulationResult[] | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const { toast } = useToast();

  const handleRunSimulation = () => {
    if (!globalSettings.startDate) {
      toast({
        variant: "destructive",
        title: "Simulation Error",
        description: "Please set a global start date for the simulation.",
      });
      return;
    }
    if (portfolios.some(p => p.allocations.reduce((sum, alloc) => sum + alloc.percentage, 0) !== 100)) {
       toast({
        variant: "destructive",
        title: "Simulation Error",
        description: "One or more portfolios have allocations that do not sum to 100%.",
      });
      return;
    }

    setIsSimulating(true);
    // Use timeout to allow UI to update to loading state
    setTimeout(() => {
      try {
        const simulationResults = runSimulation({ assets, portfolios, globalSettings });
        setResults(simulationResults);
      } catch (error) {
        console.error("Simulation failed:", error);
        toast({
          variant: "destructive",
          title: "Simulation Failed",
          description: error instanceof Error ? error.message : "An unknown error occurred.",
        });
        setResults(null);
      } finally {
        setIsSimulating(false);
      }
    }, 50);
  };

  if (results) {
    return <ResultsDisplay results={results} onBack={() => setResults(null)} />;
  }

  return (
    <div className="space-y-6">
      <DataManager />
      <Card>
        <CardHeader>
          <CardTitle>Portfolios</CardTitle>
          <CardDescription>
            Create and configure your investment portfolios. Add assets from your uploaded data.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {assets.length === 0 ? (
            <Alert>
              <FileUp className="h-4 w-4" />
              <AlertTitle>No Assets Uploaded</AlertTitle>
              <AlertDescription>
                Please upload asset data using the data management section above to start creating portfolios.
              </AlertDescription>
            </Alert>
          ) : (
            <>
              {portfolios.length > 0 && (
                <ScrollArea>
                  <div className="flex space-x-4 pb-4">
                    {portfolios.map(portfolio => (
                      <PortfolioConfig key={portfolio.id} portfolio={portfolio} />
                    ))}
                  </div>
                  <ScrollBar orientation="horizontal" />
                </ScrollArea>
              )}
              <Button onClick={() => addPortfolio()} variant="outline">
                <PlusCircle /> Add Portfolio
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      {portfolios.length > 0 && (
        <div className="flex justify-end">
          <Button onClick={handleRunSimulation} disabled={isSimulating || assets.length === 0 || portfolios.length === 0}>
            <PlayCircle />
            {isSimulating ? 'Simulating...' : 'Run Simulation'}
          </Button>
        </div>
      )}
    </div>
  );
}
