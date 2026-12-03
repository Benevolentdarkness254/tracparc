// Technical issue queue: one query key shared by the dashboard tile and the
// Issues screen, so the count can never disagree with the list behind it.
import { useQuery } from '@tanstack/react-query';
import { endpoints, type IssueReportRow } from '../../lib/api/endpoints';

export type IssueCategory = IssueReportRow['category'];

export function useIssueReports(enabled = true) {
  return useQuery({
    queryKey: ['admin-issue-reports'],
    queryFn: () => endpoints.getIssueReports(),
    enabled,
    refetchOnWindowFocus: true,
  });
}

// Relative age suits a queue; the raw ISO string is the fallback.
export function relativeAge(iso: string): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return iso;
  const minutes = Math.floor((Date.now() - then) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
  const years = Math.floor(months / 12);
  return `${years} year${years === 1 ? '' : 's'} ago`;
}
