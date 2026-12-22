import dailyContributionCss from '../../../../src/styles.css?inline';
import { App as DailyContributionsApp } from '../../../../src/App';
import personalExecutionAppCss from '../../../personal-execution/src/app.css?inline';
import personalExecutionCss from '../../../personal-execution/src/styles.css?inline';
import { EmbeddedApp as PersonalExecutionApp } from '../../../personal-execution/src/EmbeddedApp';
import { useMemo } from 'react';
import { createLiveJiraProvider } from '../../../../src/module/daily-contribution';
import type { ContributionSnapshot } from '../../../../src/shared/contracts/contribution';
import { request } from './auth';
import { EmbeddedModule, scopeModuleCss } from './EmbeddedModule';
import contributionsTheme from './contributions.css?inline';
import personalTheme from './personal.css?inline';
import { contributionProvider } from './contributions';
import { useLead } from './lead';

// Each module keeps its own stylesheet. The shared theme is added after it.
const dailyContributionsCss = `${scopeModuleCss(dailyContributionCss)}\n${contributionsTheme}`;
const personalCss = `${scopeModuleCss(`${personalExecutionCss}\n${personalExecutionAppCss}`)}\n${personalTheme}`;

/** Member 2's live source: the server reads Jira and returns a ContributionSnapshot. Servers without it answer with an error, which the page explains. */
const liveProvider = createLiveJiraProvider({ loadSnapshot: () => request<ContributionSnapshot>('daily/snapshot') });

/** Member 2's Daily Contribution Intelligence dashboard, for the projects this person leads. */
export function DailyContributionsPage() {
  const { projects } = useLead();
  const provider = useMemo(() => contributionProvider(projects), [projects]);
  return (
    <EmbeddedModule title="Daily Contributions" css={dailyContributionsCss}>
      <DailyContributionsApp demoProvider={provider} liveProvider={liveProvider} today={projects[0]?.asOf} />
    </EmbeddedModule>
  );
}

/** Member 1's Personal Execution app: the Employee Workspace. */
export function EmployeePages({ userId }: { userId: string }) {
  return <EmbeddedModule title="My work" css={personalCss}><PersonalExecutionApp userId={userId} /></EmbeddedModule>;
}
