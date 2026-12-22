import { MemoryRouter } from 'react-router-dom';
import dailyContributionCss from '../../../../src/styles.css?inline';
import { App as DailyContributionsApp } from '../../../../src/App';
import personalExecutionAppCss from '../../../personal-execution/src/app.css?inline';
import personalExecutionCss from '../../../personal-execution/src/styles.css?inline';
import { App as PersonalExecutionApp } from '../../../personal-execution/src/App';
import { EmbeddedModule, scopeModuleCss } from './EmbeddedModule';

const dailyContributionsCss = scopeModuleCss(dailyContributionCss);
const personalExecutionStyles = scopeModuleCss(`${personalExecutionCss}\n${personalExecutionAppCss}`);

/** Member 2's Daily Contribution Intelligence dashboard inside Member 3's workspace. */
export function DailyContributionsPage() {
  return (
    <EmbeddedModule title="Daily Contributions" css={dailyContributionsCss}>
      <DailyContributionsApp />
    </EmbeddedModule>
  );
}

/** Member 1's Personal Execution app, with its own router, under Member 3's workspace. */
export function PersonalExecutionPage() {
  return (
    <EmbeddedModule title="Personal Execution" css={personalExecutionStyles}>
      <MemoryRouter>
        <PersonalExecutionApp />
      </MemoryRouter>
    </EmbeddedModule>
  );
}
