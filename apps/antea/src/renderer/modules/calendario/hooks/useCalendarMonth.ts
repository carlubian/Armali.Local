import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invokeRpc } from '@armali/runtime/client';
import {
  applyCalendarDayChange,
  getYearFromDayKey,
  sortCalendarDays,
  type CalendarDayEntry,
  type DayKey,
  type GetCalendarMonthResult,
  type MonthKey,
  type UpdateCalendarDayInput,
  type UpdateCalendarDayResult,
} from '../../../../shared/calendario.js';

export const CALENDAR_MONTH_QUERY_KEY_PREFIX = ['antea', 'calendario', 'month'] as const;

export function getCalendarMonthQueryKey(month: MonthKey) {
  return [...CALENDAR_MONTH_QUERY_KEY_PREFIX, month] as const;
}

function patchMonthResultDay(
  previous: GetCalendarMonthResult | undefined,
  day: DayKey,
  nextEntry: CalendarDayEntry | null,
): GetCalendarMonthResult | undefined {
  if (!previous) return previous;

  const dayYear = getYearFromDayKey(day);
  if (!previous.years.includes(dayYear) && previous.days[day] === undefined) {
    return previous;
  }

  const nextDays: Record<DayKey, CalendarDayEntry> = { ...previous.days };
  if (nextEntry === null) {
    delete nextDays[day];
  } else {
    nextDays[day] = nextEntry;
  }

  return {
    ...previous,
    days: sortCalendarDays(nextDays),
  };
}

export function useCalendarMonth(month: MonthKey, enabled: boolean) {
  const queryClient = useQueryClient();

  const monthQuery = useQuery({
    queryKey: getCalendarMonthQueryKey(month),
    queryFn: () =>
      invokeRpc<GetCalendarMonthResult>('calendario:getMonth', {
        month,
        weekStart: 1,
      }),
    enabled,
  });

  const updateDay = useMutation({
    mutationFn: (input: UpdateCalendarDayInput) =>
      invokeRpc<UpdateCalendarDayResult>('calendario:updateDay', input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: CALENDAR_MONTH_QUERY_KEY_PREFIX });

      const previousQueries = queryClient.getQueriesData<GetCalendarMonthResult>({
        queryKey: CALENDAR_MONTH_QUERY_KEY_PREFIX,
      });

      for (const [queryKey, data] of previousQueries) {
        if (!data) continue;
        const nextEntry = applyCalendarDayChange(input.day, data.days[input.day], input.change);
        const patched = patchMonthResultDay(data, input.day, nextEntry);
        if (patched !== data) {
          queryClient.setQueryData<GetCalendarMonthResult>(queryKey, patched);
        }
      }

      return { previousQueries };
    },
    onError: (_error, _input, context) => {
      if (!context?.previousQueries) return;
      for (const [queryKey, data] of context.previousQueries) {
        queryClient.setQueryData<GetCalendarMonthResult | undefined>(queryKey, data);
      }
    },
    onSuccess: (result) => {
      const cachedQueries = queryClient.getQueriesData<GetCalendarMonthResult>({
        queryKey: CALENDAR_MONTH_QUERY_KEY_PREFIX,
      });

      for (const [queryKey, data] of cachedQueries) {
        if (!data) continue;
        const patched = patchMonthResultDay(data, result.day, result.entry);
        if (patched !== data) {
          queryClient.setQueryData<GetCalendarMonthResult>(queryKey, patched);
        }
      }
    },
  });

  const openFolder = useMutation({
    mutationFn: () => invokeRpc<{ path: string }>('calendario:openFolder'),
  });

  return {
    monthQuery,
    updateDay,
    openFolder,
  };
}
