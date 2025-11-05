
'use client';
import { ChangeEvent, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { usePortfolioStore, usePortfolioActions } from '@/context/portfolio-context';
import { useToast } from '@/hooks/use-toast';
import { parseCSV, parseJSON, readFileAsText } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Download, FileUp, Upload, X, RotateCcw } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { DateSelector } from '../date-selector';
import { cn } from '@/lib/utils';

export function DataManager() {
  const store = usePortfolioStore(s => s);
  const { addAsset, removeAsset, setGlobalStartDate, importSession, resetState } = usePortfolioActions();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFileUpload = async (files: FileList | null) => {
    if (!files) return;

    for (const file of files) {
      try {
        const fileContent = await readFileAsText(file);
        const fileName = file.name.split('.')[0];
        let data;

        if (file.type === 'text/csv') {
          data = parseCSV(fileContent);
        } else if (file.type === 'application/json') {
          data = parseJSON(fileContent);
        } else {
          toast({ variant: 'destructive', title: 'Unsupported file type', description: `File ${file.name} is not a CSV or JSON.` });
          continue;
        }

        addAsset({
          id: `asset_${Date.now()}_${Math.random()}`,
          name: fileName.toUpperCase(),
          data,
        });

        toast({ title: 'Asset added', description: `${fileName.toUpperCase()} has been uploaded and processed.` });
      } catch (error) {
        toast({ variant: 'destructive', title: `Error processing ${file.name}`, description: (error as Error).message });
      }
    }
  };
  
  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };
  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    handleFileUpload(e.dataTransfer.files);
  };


  const handleExport = () => {
    const { actions, isInitialized, ...stateToExport } = store;
    const dataStr = JSON.stringify(stateToExport, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);
    const exportFileDefaultName = 'PortfolioPilot_session.json';
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportFileDefaultName);
    linkElement.click();
    toast({ title: 'Session exported successfully.' });
  };

  const handleImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fileContent = await readFileAsText(file);
      const importedData = JSON.parse(fileContent);
      importSession(importedData);
      toast({ title: 'Session imported successfully.' });
    } catch (error) {
      toast({ variant: 'destructive', title: 'Import failed', description: (error as Error).message });
    }
    // Reset file input to allow re-uploading the same file
    if(fileInputRef.current) fileInputRef.current.value = "";
  };
  
  const minDate = store.assets.length > 0 ? new Date(Math.max(...store.assets.map(a => new Date(a.data[0]?.date).getTime()))) : undefined;
  
  return (
    <Card>
      <CardHeader>
        <CardTitle>Data & Session Management</CardTitle>
        <CardDescription>Upload asset data, manage your session, and set global simulation parameters.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div 
          className={cn("border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors", isDragging ? 'border-primary bg-accent/20' : 'border-border hover:border-primary/50')}
          onClick={() => fileInputRef.current?.click()}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        >
          <FileUp className="mx-auto h-12 w-12 text-muted-foreground" />
          <p className="mt-4 text-sm text-muted-foreground">
            Drag & drop CSV or JSON files here, or click to select files.
          </p>
          <Input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept=".csv,.json"
            multiple
            onChange={(e) => handleFileUpload(e.target.files)}
          />
        </div>
        <div className="space-y-2">
            <h3 className="text-sm font-medium">Uploaded Assets</h3>
            {store.assets.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                    {store.assets.map(asset => (
                        <Badge key={asset.id} variant="secondary" className="flex items-center gap-1.5">
                            {asset.name}
                            <button onClick={() => removeAsset(asset.id)} className="rounded-full hover:bg-muted-foreground/20 p-0.5">
                               <X className="h-3 w-3" />
                            </button>
                        </Badge>
                    ))}
                </div>
            ) : <p className="text-sm text-muted-foreground">No assets uploaded yet.</p>}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <DateSelector
              label="Global Simulation Start Date"
              description="The simulation will start from this date for all portfolios. Must be on or after the first date available for all assets."
              date={store.globalSettings.startDate}
              setDate={setGlobalStartDate}
              disabled={store.assets.length === 0}
              minDate={minDate}
            />
             <div className="flex flex-wrap gap-2 md:pt-11">
                <Button variant="outline" onClick={() => document.getElementById('import-session-input')?.click()}>
                    <Upload /> Import Session
                </Button>
                <Input id="import-session-input" type="file" className="hidden" accept=".json" onChange={handleImport} />
                <Button variant="outline" onClick={handleExport} disabled={store.portfolios.length === 0 && store.assets.length === 0}>
                    <Download /> Export Session
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive">
                      <RotateCcw /> Reset All
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This action cannot be undone. This will permanently delete all your uploaded assets, configured portfolios, and session settings.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={resetState}>Continue</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
            </div>
        </div>
      </CardContent>
    </Card>
  );
}
