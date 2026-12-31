import { useId } from 'react';
import type { WebSearchProvider } from '../../../types';
import type { EffectiveTheme } from '../../types-ui';

interface ProviderBadgeSpec {
  label: string;
  viewWidth: number;
  iconLight: readonly [string, string];
  iconDark: readonly [string, string];
  wordLight: string;
  wordDark: string;
  path: string;
  hasInnerBackdrop?: boolean;
}

const PROVIDER_BADGES: Record<Exclude<WebSearchProvider, 'default' | 'google'>, ProviderBadgeSpec> = {
  bing: {
    label: 'Bing',
    viewWidth: 168,
    iconLight: ['#008373', '#00809D'],
    iconDark: ['#2dd4bf', '#22d3ee'],
    wordLight: '#0f766e',
    wordDark: '#5eead4',
    path: 'M20.176 15.406a6.48 6.48 0 0 1-1.736 4.414c1.338-1.47.803-3.869-1.003-4.635c-.862-.305-2.488-.85-3.367-1.158a1.83 1.83 0 0 1-.932-.818c-.381-.975-1.163-2.968-1.548-3.948c-.095-.285-.31-.625-.265-.938c.046-.598.724-1.003 1.276-.754l3.682 1.888c.621.292 1.305.692 1.796 1.172a6.5 6.5 0 0 1 2.097 4.777m-1.44 1.888c-.264-1.194-1.135-1.744-2.216-2.028c-1.527.902-4.853 2.878-6.952 4.13c-1.103.68-2.13 1.35-2.919 1.242a2.866 2.866 0 0 1-2.77-2.325c-.012-.048-.008-.03-.001.01a6.4 6.4 0 0 0 .947 2.653a6.5 6.5 0 0 0 5.486 3.022c1.908.062 3.536-1.153 5.099-2.096c.292-.188.804-.496 1.332-.831l1.423-1.51c.553-.577.764-1.426.571-2.267m-12.04 2.97c.422 0 .822-.1 1.173-.29c.355-.215.964-.579 1.7-1.018L9.57 4.502c0-.99-.497-1.864-1.257-2.382c-.08-.059-2.91-1.901-2.99-1.956c-.605-.432-1.523.045-1.5.797v14.887l.417 2.36a2.49 2.49 0 0 0 2.455 2.056z'
  },
  baidu: {
    label: '百度',
    viewWidth: 164,
    iconLight: ['#2932E1', '#3b82f6'],
    iconDark: ['#60a5fa', '#818cf8'],
    wordLight: '#2932E1',
    wordDark: '#60a5fa',
    path: 'M9.154 0C7.71 0 6.54 1.658 6.54 3.707c0 2.051 1.171 3.71 2.615 3.71c1.446 0 2.614-1.659 2.614-3.71C11.768 1.658 10.6 0 9.154 0m7.025.594C14.86.58 13.347 2.589 13.2 3.927c-.187 1.745.25 3.487 2.179 3.735c1.933.25 3.175-1.806 3.422-3.364c.252-1.555-.995-3.364-2.362-3.674a1.2 1.2 0 0 0-.261-.03zM3.582 5.535a3 3 0 0 0-.156.008c-2.118.19-2.428 3.24-2.428 3.24c-.287 1.41.686 4.425 3.297 3.864c2.617-.561 2.262-3.68 2.183-4.362c-.125-1.018-1.292-2.773-2.896-2.75m16.534 1.753c-2.308 0-2.617 2.119-2.617 3.616c0 1.43.121 3.425 2.988 3.362s2.553-3.238 2.553-3.988c0-.745-.62-2.99-2.924-2.99m-8.264 2.478c-1.424.014-2.708.925-3.323 1.947c-1.118 1.868-2.863 3.05-3.112 3.363c-.25.309-3.61 2.116-2.864 5.42c.746 3.301 3.365 3.237 3.365 3.237s1.93.19 4.171-.31c2.24-.495 4.17.123 4.17.123s5.233 1.748 6.665-1.616c1.43-3.364-.808-5.109-.808-5.109s-2.99-2.306-4.736-4.798c-1.072-1.665-2.348-2.268-3.528-2.257m-2.234 3.84l1.542.024v8.197H7.758c-1.47-.291-2.055-1.292-2.13-1.462c-.072-.173-.488-.976-.268-2.343c.635-2.049 2.447-2.196 2.447-2.196h1.81zm3.964 2.39v3.881c.096.413.612.488.612.488h1.614v-4.343h1.689v5.782h-3.915c-1.517-.39-1.59-1.465-1.59-1.465v-4.317zm-5.458 1.147c-.66.197-.978.708-1.05.928c-.076.22-.247.78-.1 1.269c.294 1.095 1.248 1.144 1.248 1.144h1.37v-3.34z'
  },
  duckduckgo: {
    label: 'DuckDuckGo',
    viewWidth: 468,
    iconLight: ['#DE5833', '#f97316'],
    iconDark: ['#fb923c', '#f97316'],
    wordLight: '#DE5833',
    wordDark: '#fb923c',
    path: 'M12 0C5.37 0 0 5.37 0 12s5.37 12 12 12s12-5.37 12-12S18.63 0 12 0m0 .984C18.083.984 23.016 5.916 23.016 12S18.084 23.016 12 23.016S.984 18.084.984 12S5.916.984 12 .984m0 .938C6.434 1.922 1.922 6.434 1.922 12c0 4.437 2.867 8.205 6.85 9.55c-.237-.82-.776-2.753-1.6-6.052c-1.184-4.741-2.064-8.606 2.379-9.813c.047-.011.064-.064.03-.093c-.514-.467-1.382-.548-2.233-.38a.06.06 0 0 1-.07-.058c0-.011 0-.023.011-.035c.205-.286.572-.507.822-.64a1.8 1.8 0 0 0-.607-.335c-.059-.022-.059-.12-.006-.144q.008-.01.024-.012c1.749-.233 3.586.292 4.49 1.448a.1.1 0 0 0 .035.023c2.968.635 3.509 4.837 3.328 5.998a9.6 9.6 0 0 0 2.346-.576c.746-.286 1.008-.222 1.101-.053c.1.193-.018.513-.28.81c-.496.567-1.393 1.01-2.974 1.137c-.546.044-1.029.024-1.445.006c-.789-.035-1.339-.059-1.633.39c-.192.298-.041.998 1.487 1.22c1.09.157 2.078.047 2.798-.034c.643-.07 1.073-.118 1.172.069c.21.402-.996 1.207-3.066 1.224q-.238-.002-.467-.011c-1.283-.065-2.227-.414-2.816-.735a.1.1 0 0 1-.035-.017c-.105-.059-.31.045-.188.267c.07.134.444.478 1.004.776c-.058.466.087 1.184.338 2l.088-.016q.063-.015.134-.025c.507-.082.775.012.926.175c.717-.536 1.913-1.294 2.03-1.154c.583.694.66 2.332.53 2.99q-.006.018-.04.035c-.274.117-1.783-.296-1.783-.511c-.059-1.075-.26-1.173-.493-1.225h-.156a.1.1 0 0 1 .018.03l.052.12c.093.257.24 1.063.13 1.26c-.112.199-.835.297-1.284.303c-.443.006-.543-.158-.637-.408c-.07-.204-.103-.675-.103-.95a1 1 0 0 1 .012-.216c-.134.058-.333.193-.397.281c-.017.262-.017.682.123 1.149c.07.221-1.518 1.164-1.74.99c-.227-.181-.634-1.952-.459-2.67c-.187.017-.338.075-.42.191c-.367.508.093 2.933.582 3.248c.257.169 1.54-.553 2.176-1.095c.105.145.305.158.553.158c.326-.012.782-.06 1.103-.158c.192.45.423.972.613 1.388c4.47-1.032 7.803-5.037 7.803-9.82c0-5.566-4.512-10.078-10.078-10.078m1.791 5.646c-.42 0-.678.146-.795.332c-.023.047.047.094.094.07c.14-.075.357-.161.701-.156c.328.006.516.09.67.159l.023.01c.041.017.088-.03.059-.065c-.134-.18-.332-.35-.752-.35m-5.078.198a1.2 1.2 0 0 0-.522.082c-.454.169-.67.526-.67.76c0 .051.112.057.141.011c.081-.123.21-.31.617-.478c.408-.17.73-.146.951-.094c.047.012.083-.041.041-.07a1 1 0 0 0-.558-.211m5.434 1.423a.65.65 0 0 0-.655.647a.652.652 0 0 0 1.307 0a.646.646 0 0 0-.652-.647m.283.262h.008a.17.17 0 0 1 .17.17c0 .093-.077.17-.17.17a.17.17 0 0 1-.17-.17c0-.09.072-.165.162-.17m-5.358.076a.75.75 0 0 0-.758.758c0 .42.338.758.758.758s.758-.337.758-.758a.756.756 0 0 0-.758-.758m.328.303h.01a.199.199 0 1 1 0 .397a.195.195 0 0 1-.197-.198c0-.107.082-.194.187-.199',
    hasInnerBackdrop: true
  }
};

const GOOGLE_PATHS: readonly { d: string; light: string; dark: string }[] = [
  {
    light: '#EA4335',
    dark: '#F87171',
    d: 'M115.75 47.18c0 12.77-9.99 22.18-22.25 22.18s-22.25-9.41-22.25-22.18C71.25 34.32 81.24 25 93.5 25s22.25 9.32 22.25 22.18zm-9.74 0c0-7.98-5.79-13.44-12.51-13.44S80.99 39.2 80.99 47.18c0 7.9 5.79 13.44 12.51 13.44s12.51-5.55 12.51-13.44z'
  },
  {
    light: '#FBBC05',
    dark: '#FBBF24',
    d: 'M163.75 47.18c0 12.77-9.99 22.18-22.25 22.18s-22.25-9.41-22.25-22.18c0-12.85 9.99-22.18 22.25-22.18s22.25 9.32 22.25 22.18zm-9.74 0c0-7.98-5.79-13.44-12.51-13.44s-12.51 5.46-12.51 13.44c0 7.9 5.79 13.44 12.51 13.44s12.51-5.55 12.51-13.44z'
  },
  {
    light: '#4285F4',
    dark: '#60A5FA',
    d: 'M209.75 26.34v39.82c0 16.38-9.66 23.07-21.08 23.07-10.75 0-17.22-7.19-19.66-13.07l8.48-3.53c1.51 3.61 5.21 7.87 11.17 7.87 7.31 0 11.84-4.51 11.84-13v-3.19h-.34c-2.18 2.69-6.38 5.04-11.68 5.04-11.09 0-21.25-9.66-21.25-22.09 0-12.52 10.16-22.26 21.25-22.26 5.29 0 9.49 2.35 11.68 4.96h.34v-3.61h9.25zm-8.56 20.92c0-7.81-5.21-13.52-11.84-13.52-6.72 0-12.35 5.71-12.35 13.52 0 7.73 5.63 13.36 12.35 13.36 6.63 0 11.84-5.63 11.84-13.36z'
  },
  {
    light: '#34A853',
    dark: '#4ADE80',
    d: 'M225 3v65h-9.5V3h9.5z'
  },
  {
    light: '#EA4335',
    dark: '#F87171',
    d: 'M262.02 54.48l7.56 5.04c-2.44 3.61-8.32 9.83-18.48 9.83-12.6 0-22.01-9.74-22.01-22.18 0-13.19 9.49-22.18 20.92-22.18 11.51 0 17.14 9.16 18.98 14.11l1.01 2.52-29.65 12.28c2.27 4.45 5.8 6.72 10.75 6.72 4.96 0 8.4-2.44 10.92-6.14zm-23.27-7.98l19.82-8.23c-1.09-2.77-4.37-4.7-8.23-4.7-4.95 0-11.84 4.37-11.59 12.93z'
  },
  {
    light: '#4285F4',
    dark: '#60A5FA',
    d: 'M35.29 41.41V32H67c.31 1.64.47 3.58.47 5.68 0 7.06-1.93 15.79-8.15 22.01-6.05 6.3-13.78 9.66-24.02 9.66C16.32 69.35.36 53.89.36 34.91.36 15.93 16.32.47 35.3.47c10.5 0 17.98 4.12 23.6 9.49l-6.64 6.64c-4.03-3.78-9.49-6.72-16.97-6.72-13.86 0-24.7 11.17-24.7 25.03 0 13.86 10.84 25.03 24.7 25.03 8.99 0 14.11-3.61 17.39-6.89 2.66-2.66 4.41-6.46 5.1-11.65l-22.49.01z'
  }
];

export function WebProviderMark({
  provider,
  effectiveTheme = 'light'
}: {
  provider: Exclude<WebSearchProvider, 'default'>;
  effectiveTheme?: EffectiveTheme;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const isDark = effectiveTheme === 'dark';
  const topA = isDark ? 0.82 : 0.74;
  const midA = isDark ? 0.5 : 0.44;
  const botA = 0.05;

  if (provider === 'google') {
    const fadeGradId = `qi-google-fade-${uid}`;
    return (
      <svg
        viewBox="0 0 272 92"
        width={272}
        height={92}
        fill="none"
        aria-hidden="true"
        className="h-[64px] w-auto max-w-[calc(100vw-64px)] sm:h-[88px]"
      >
        <defs>
          <linearGradient id={fadeGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity={isDark ? 0.86 : 0.78} />
            <stop offset="56%" stopColor="#ffffff" stopOpacity={isDark ? 0.56 : 0.5} />
            <stop offset="100%" stopColor="#ffffff" stopOpacity={0.07} />
          </linearGradient>
          <mask id={`${fadeGradId}-mask`}>
            <rect x="0" y="0" width="272" height="92" fill={`url(#${fadeGradId})`} />
          </mask>
        </defs>
        <g mask={`url(#${fadeGradId}-mask)`}>
          {GOOGLE_PATHS.map((segment, index) => (
            <path key={index} fill={isDark ? segment.dark : segment.light} d={segment.d} />
          ))}
        </g>
      </svg>
    );
  }

  const spec = PROVIDER_BADGES[provider];
  const iconStops = isDark ? spec.iconDark : spec.iconLight;
  const wordColor = isDark ? spec.wordDark : spec.wordLight;
  const iconGradId = `qi-provider-icon-${provider}-${uid}`;
  const iconFadeId = `qi-provider-icon-fade-${provider}-${uid}`;
  const iconMaskId = `qi-provider-icon-mask-${provider}-${uid}`;
  const textGradId = `qi-provider-text-${provider}-${uid}`;

  return (
    <span className="inline-flex h-full max-w-[calc(100vw-64px)] items-center gap-3 sm:gap-3.5">
      <svg
        viewBox="0 0 24 24"
        width={68}
        height={68}
        fill="none"
        aria-hidden="true"
        className="size-[46px] shrink-0 sm:size-[68px]"
      >
        <defs>
          <linearGradient id={iconGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={iconStops[0]} stopOpacity={spec.hasInnerBackdrop ? 1 : isDark ? 0.78 : 0.72} />
            <stop offset="56%" stopColor={iconStops[1]} stopOpacity={spec.hasInnerBackdrop ? 1 : isDark ? 0.48 : 0.44} />
            <stop offset="100%" stopColor={iconStops[1]} stopOpacity={spec.hasInnerBackdrop ? 1 : 0.08} />
          </linearGradient>
          {spec.hasInnerBackdrop && (
            <>
              <linearGradient id={iconFadeId} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity={isDark ? 0.8 : 0.74} />
                <stop offset="56%" stopColor="#ffffff" stopOpacity={isDark ? 0.5 : 0.46} />
                <stop offset="100%" stopColor="#ffffff" stopOpacity={0.08} />
              </linearGradient>
              <mask id={iconMaskId}>
                <rect x="0" y="0" width="24" height="24" fill={`url(#${iconFadeId})`} />
              </mask>
            </>
          )}
        </defs>
        {spec.hasInnerBackdrop ? (
          <g mask={`url(#${iconMaskId})`}>
            <circle cx="12" cy="12" r="11.2" fill="#ffffff" fillOpacity={isDark ? 0.2 : 0.72} />
            <path d={spec.path} fill={`url(#${iconGradId})`} />
          </g>
        ) : (
          <path d={spec.path} fill={`url(#${iconGradId})`} />
        )}
      </svg>
      <svg
        viewBox={`0 0 ${spec.viewWidth} 102`}
        width={spec.viewWidth}
        height={102}
        aria-hidden="true"
        className="h-[66px] w-auto min-w-0 sm:h-[94px]"
      >
        <defs>
          <linearGradient id={textGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={wordColor} stopOpacity={topA} />
            <stop offset="56%" stopColor={wordColor} stopOpacity={midA} />
            <stop offset="100%" stopColor={wordColor} stopOpacity={botA} />
          </linearGradient>
        </defs>
        <text
          x="50%"
          y="78"
          textAnchor="middle"
          fill={`url(#${textGradId})`}
          fontSize="76"
          fontWeight="700"
          letterSpacing="-0.03em"
          fontFamily='-apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", system-ui, sans-serif'
        >
          {spec.label}
        </text>
      </svg>
    </span>
  );
}
