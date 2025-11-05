
'use client';

import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { format, addYears, subYears, addMonths, subMonths, addWeeks, subWeeks } from 'date-fns';
import { Calendar as CalendarIcon } from 'lucide-react';

interface DateSelectorProps {
  label: string;
  description?: string;
  date: string | null;
  setDate: (date: string | null) => void;
  minDate?: Date;
  disabled?: boolean;
}

export function DateSelector({ label, description, date, setDate, minDate, disabled }: DateSelectorProps) {

  const handleDateChange = (adjustment: (date: Date) => Date) => {
    const baseDate = date ? new Date(date) : new Date();
    const newDate = adjustment(baseDate);
    if (minDate && newDate < minDate) {
      setDate(format(minDate, 'yyyy-MM-dd'));
    } else {
      setDate(format(newDate, 'yyyy-MM-dd'));
    }
  };

  const selectedDate = date ? new Date(date) : null;

  return (
    <div className="space-y-2">
      <label className="text-sm font-medium">{label}</label>
      {description && <p className="text-xs text-muted-foreground mt-1">{description}</p>}
       <Popover>
          <PopoverTrigger asChild>
          <Button
              variant={"outline"}
              className={cn(
              "w-full justify-start text-left font-normal gap-2",
              !date && "text-muted-foreground"
              )}
              disabled={disabled}
          >
              <CalendarIcon />
              {date ? format(new Date(date), "PPP") : <span>Pick a date</span>}
          </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0">
          <Calendar
              mode="single"
              selected={selectedDate || undefined}
              onSelect={(d) => setDate(d ? format(d, 'yyyy-MM-dd') : null)}
              disabled={(d) => minDate ? d < minDate : false}
              initialFocus
          />
          </PopoverContent>
      </Popover>
      <div className="flex flex-wrap gap-1">
        <Button variant="outline" size="sm" onClick={() => handleDateChange(d => subYears(d, 1))} disabled={disabled}>-1Y</Button>
        <Button variant="outline" size="sm" onClick={() => handleDateChange(d => addYears(d, 1))} disabled={disabled}>+1Y</Button>
        <Button variant="outline" size="sm" onClick={() => handleDateChange(d => subMonths(d, 1))} disabled={disabled}>-1M</Button>
        <Button variant="outline" size="sm" onClick={() => handleDateChange(d => addMonths(d, 1))} disabled={disabled}>+1M</Button>
        <Button variant="outline" size="sm" onClick={() => handleDateChange(d => subWeeks(d, 1))} disabled={disabled}>-1W</Button>
        <Button variant="outline" size="sm" onClick={() => handleDateChange(d => addWeeks(d, 1))} disabled={disabled}>+1W</Button>
      </div>
    </div>
  );
}
