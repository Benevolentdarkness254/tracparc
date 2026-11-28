// Device-responsive layout primitives for the Operations Enterprise system.
// DESIGN.md §Layout: Mobile <640, Tablet 640–1024, Desktop >1024, 12-column
// grid, 16px gutters, 24px outer margin on desk / 16px on mobile. Screens use
// these helpers instead of sprinkling Platform.OS checks: a tablet (or a wide
// phone in landscape) gets the desk layout on BOTH platforms.
import { useWindowDimensions } from 'react-native';
import { spacing, type, fonts } from './tokens';

export type Breakpoint = 'mobile' | 'tablet' | 'desktop';

export const BREAKPOINTS = { tablet: 640, desktop: 1024 } as const;

export function breakpointForWidth(width: number): Breakpoint {
  if (width >= BREAKPOINTS.desktop) return 'desktop';
  if (width >= BREAKPOINTS.tablet) return 'tablet';
  return 'mobile';
}

export interface ResponsiveLayout {
  width: number;
  height: number;
  breakpoint: Breakpoint;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  /** Number of content columns: 1 on mobile, 2 on tablet, 3 on desktop. */
  columns: 1 | 2 | 3;
  /** Gap between grid columns. */
  gutter: number;
  /** Page-side margin. */
  outerMargin: number;
  /** Max content width on desktop (centred); undefined = fill. */
  contentMaxWidth: number | undefined;
  /** headline-xl drops from 32 to 26 on mobile. */
  displayType: { fontFamily: string; fontSize: number; lineHeight: number; letterSpacing?: number };
}

export function useResponsive(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  const breakpoint = breakpointForWidth(width);
  const isMobile = breakpoint === 'mobile';
  const isDesktop = breakpoint === 'desktop';
  return {
    width,
    height,
    breakpoint,
    isMobile,
    isTablet: breakpoint === 'tablet',
    isDesktop,
    columns: isDesktop ? 3 : breakpoint === 'tablet' ? 2 : 1,
    gutter: spacing.md,
    outerMargin: isMobile ? spacing.md : spacing.lg,
    contentMaxWidth: isDesktop ? 1200 : undefined,
    displayType: isMobile
      ? { fontFamily: fonts.bold, fontSize: 26, lineHeight: 34, letterSpacing: -0.26 }
      : type.headlineXl,
  };
}

/** Pick a value per breakpoint without repeating ternaries at call sites. */
export function responsiveValue<T>(
  layout: ResponsiveLayout,
  values: { mobile: T; tablet?: T; desktop?: T },
): T {
  if (layout.isDesktop) return values.desktop ?? values.tablet ?? values.mobile;
  if (layout.isTablet) return values.tablet ?? values.mobile;
  return values.mobile;
}
