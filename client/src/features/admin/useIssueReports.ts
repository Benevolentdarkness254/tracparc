// The queue of technical issue reports.
//
// One query, one key: the home dashboard tile and the Issues screen read the
// same rows, so the count on the dashboard can never disagree with the list
// behind it. It lives outside the route file because the home screen needs
// the count while the Issues screen needs the rows.
import { useQuery } from '@tanstack/react-query';
import { endpoints, type IssueReportRow } from '../../lib/api/endpoints';

export type IssueCategory = IssueReportRow['category'];

export function useIssueReports(enabled = true) {
  return useQuery({
    queryKey: ['admin-issue-reports'],
    queryFn: () => endpoints.getIssueReports(),
    enabled,
    // A support queue is read, not audited: the administrator wants to see
    // what arrived since the last look, so a return to the app refetches.
    refetchOnWindowFocus: true,
  });
}

// A queue is read, not audited: "2 hours ago" is the useful fact. The raw
// timestamp stays as the fallback so a malformed date still shows something.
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
